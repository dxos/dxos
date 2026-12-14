//
// Copyright 2026 DXOS.org
//
// External scanner for the mdl grammar: classifies each line at its start. It consumes the line's indentation and
// then peeks ahead (past `mark_end`) to tell a header, a field, an op signature, an item, a comment and prose apart,
// and remembers the indentation of a `key: |` or `key: >` field so the deeper lines below it read as prose.
//

#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

enum TokenType { HEADER_START, FIELD_START, COMMENT_START, ITEM_START, TEXT_START, BLANK_START, SIGNATURE_START };

typedef struct {
  /** The indentation of the open block scalar's field, or -1 when no scalar is open. */
  int16_t scalar_indent;
  /** Whether a line was scanned; only the first line can be the header. */
  bool started;
} Scanner;

static bool is_alpha(int32_t c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }

static bool is_digit(int32_t c) { return c >= '0' && c <= '9'; }

static bool is_word(int32_t c) { return is_alpha(c) || is_digit(c) || c == '_' || c == '-'; }

static bool is_space(int32_t c) { return c == ' ' || c == '\t'; }

static bool is_eol(TSLexer *lexer) { return lexer->lookahead == '\n' || lexer->lookahead == '\r' || lexer->eof(lexer); }

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static void skip_spaces(TSLexer *lexer) {
  while (is_space(lexer->lookahead)) {
    advance(lexer);
  }
}

static bool is_ident_start(int32_t c) { return is_alpha(c) || c == '_'; }

static bool is_ident(int32_t c) { return is_alpha(c) || is_digit(c) || c == '_'; }

/** A cursor over the rest of the line that remembers whether whitespace came last, since a `#` comment needs it. */
typedef struct {
  TSLexer *lexer;
  bool spaced;
} Cursor;

static void next(Cursor *cursor) {
  advance(cursor->lexer);
  cursor->spaced = false;
}

static void skip(Cursor *cursor) {
  while (is_space(cursor->lexer->lookahead)) {
    advance(cursor->lexer);
    cursor->spaced = true;
  }
}

static bool eat(Cursor *cursor, int32_t c) {
  if (cursor->lexer->lookahead != c) {
    return false;
  }
  next(cursor);
  return true;
}

/** `→` or `->`. */
static bool scan_arrow(Cursor *cursor) {
  if (eat(cursor, 0x2192)) {
    return true;
  }
  return eat(cursor, '-') && eat(cursor, '>');
}

/** A parameter or record key, `[A-Za-z_]\w*(-\w+)*`, as the grammar's `name` matches it. */
static bool scan_name(Cursor *cursor) {
  if (!is_ident_start(cursor->lexer->lookahead)) {
    return false;
  }
  for (;;) {
    while (is_ident(cursor->lexer->lookahead)) {
      next(cursor);
    }
    if (!eat(cursor, '-')) {
      return true;
    }
    if (!is_ident(cursor->lexer->lookahead)) {
      return false;
    }
  }
}

static bool scan_type(Cursor *cursor);

/** `name[?][: Type]`, the shape of a parameter and of a record field; specs often leave the type out. */
static bool scan_typed_name(Cursor *cursor) {
  if (!scan_name(cursor)) {
    return false;
  }
  eat(cursor, '?');
  skip(cursor);
  if (!eat(cursor, ':')) {
    return true;
  }
  skip(cursor);
  return scan_type(cursor);
}

/** `( [param (, param)*] )`; the opening parenthesis is the lookahead. */
static bool scan_parameters(Cursor *cursor) {
  next(cursor);
  skip(cursor);
  if (eat(cursor, ')')) {
    return true;
  }
  for (;;) {
    if (!scan_typed_name(cursor)) {
      return false;
    }
    skip(cursor);
    if (eat(cursor, ')')) {
      return true;
    }
    if (!eat(cursor, ',')) {
      return false;
    }
    skip(cursor);
  }
}

/** `{ [field ((,|;) field)*] }`; the opening brace is the lookahead. */
static bool scan_record(Cursor *cursor) {
  next(cursor);
  skip(cursor);
  if (eat(cursor, '}')) {
    return true;
  }
  for (;;) {
    if (!scan_typed_name(cursor)) {
      return false;
    }
    skip(cursor);
    if (eat(cursor, '}')) {
      return true;
    }
    if (!(eat(cursor, ',') || eat(cursor, ';'))) {
      return false;
    }
    skip(cursor);
  }
}

/** A dotted name with optional `<args>`, a record, or a function type `(params) → Type`. */
static bool scan_primary_type(Cursor *cursor, bool *function) {
  int32_t first = cursor->lexer->lookahead;
  if (first == '{') {
    return scan_record(cursor);
  }
  if (first == '(') {
    *function = true;
    if (!scan_parameters(cursor)) {
      return false;
    }
    skip(cursor);
    if (!scan_arrow(cursor)) {
      return false;
    }
    skip(cursor);
    return scan_type(cursor);
  }
  if (!is_ident_start(first)) {
    return false;
  }
  do {
    if (!is_ident_start(cursor->lexer->lookahead)) {
      return false;
    }
    while (is_ident(cursor->lexer->lookahead)) {
      next(cursor);
    }
  } while (eat(cursor, '.'));
  if (eat(cursor, '<')) {
    skip(cursor);
    for (;;) {
      if (!scan_type(cursor)) {
        return false;
      }
      skip(cursor);
      if (eat(cursor, '>')) {
        break;
      }
      if (!eat(cursor, ',')) {
        return false;
      }
      skip(cursor);
    }
  }
  return true;
}

/**
 * A type: `|`-joined members, each a primary type with `[]` and `?` suffixes, or a function type. A function type's
 * return type runs to the end of the type, so it takes no suffix and is never a union member.
 */
static bool scan_type(Cursor *cursor) {
  for (bool member = false;; member = true) {
    bool function = false;
    if (member && cursor->lexer->lookahead == '(') {
      return false;
    }
    if (!scan_primary_type(cursor, &function)) {
      return false;
    }
    if (function) {
      return true;
    }
    for (;;) {
      if (eat(cursor, '[')) {
        if (!eat(cursor, ']')) {
          return false;
        }
      } else if (!eat(cursor, '?')) {
        break;
      }
    }
    skip(cursor);
    if (!eat(cursor, '|')) {
      return true;
    }
    skip(cursor);
  }
}

/** Whether the rest of the line, after an op's arrow, is `Type [# comment]`. */
static bool scan_return_type(Cursor *cursor) {
  skip(cursor);
  if (!scan_type(cursor)) {
    return false;
  }
  skip(cursor);
  return is_eol(cursor->lexer) || (cursor->spaced && cursor->lexer->lookahead == '#');
}

/**
 * Whether the rest of the line, after an op's name, is `[(params)] → Type [# comment]`. A line that does not parse
 * whole stays prose, so the grammar never meets a signature it cannot parse.
 */
static bool scan_signature_rest(Cursor *cursor) {
  if (cursor->lexer->lookahead == '(' && !scan_parameters(cursor)) {
    return false;
  }
  skip(cursor);
  return scan_arrow(cursor) && scan_return_type(cursor);
}

typedef enum { LINE_TEXT, LINE_FIELD, LINE_SIGNATURE } LineKind;

/**
 * Classifies a line that starts with a letter or `_`: a field is `key[ id][?]:` followed by whitespace or the end of
 * the line, and sets `*scalar` when the value is a block scalar indicator (`|` or `>`, optionally with a comment); an
 * op signature, only on an indented line, is `name[?][(params)] → Type`.
 */
static LineKind scan_keyed_line(TSLexer *lexer, bool indented, bool *scalar) {
  Cursor cursor = {lexer, false};
  // Whether the key so far is also a valid op name, which may not end with or double a hyphen.
  bool name = true;
  while (is_word(lexer->lookahead)) {
    if (lexer->lookahead == '-') {
      next(&cursor);
      if (lexer->lookahead == '>') {
        bool signature = indented && name && eat(&cursor, '>') && scan_return_type(&cursor);
        return signature ? LINE_SIGNATURE : LINE_TEXT;
      }
      name = name && is_ident(lexer->lookahead);
    } else {
      next(&cursor);
    }
  }
  bool optional = eat(&cursor, '?');
  if (lexer->lookahead == '(' || lexer->lookahead == 0x2192) {
    return indented && name && scan_signature_rest(&cursor) ? LINE_SIGNATURE : LINE_TEXT;
  }
  if (is_space(lexer->lookahead)) {
    skip(&cursor);
    if (lexer->lookahead == 0x2192 || lexer->lookahead == '-') {
      return indented && name && scan_signature_rest(&cursor) ? LINE_SIGNATURE : LINE_TEXT;
    }
    if (optional) {
      return LINE_TEXT;
    }
    // A nested id, as in `req F-1.1:`.
    if (!(is_alpha(lexer->lookahead) || is_digit(lexer->lookahead) || lexer->lookahead == '$')) {
      return LINE_TEXT;
    }
    while (is_word(lexer->lookahead) || lexer->lookahead == '.' || lexer->lookahead == '$') {
      advance(lexer);
    }
    if (lexer->lookahead == '?') {
      advance(lexer);
    }
  }
  if (lexer->lookahead != ':') {
    return LINE_TEXT;
  }
  advance(lexer);
  if (!(is_space(lexer->lookahead) || is_eol(lexer))) {
    return LINE_TEXT;
  }
  skip_spaces(lexer);
  if (lexer->lookahead == '|' || lexer->lookahead == '>') {
    advance(lexer);
    while (lexer->lookahead == '-' || lexer->lookahead == '+' || is_digit(lexer->lookahead)) {
      advance(lexer);
    }
    skip_spaces(lexer);
    *scalar = is_eol(lexer) || lexer->lookahead == '#';
  }
  return LINE_FIELD;
}

void *tree_sitter_mdl_external_scanner_create(void) {
  Scanner *scanner = calloc(1, sizeof(Scanner));
  scanner->scalar_indent = -1;
  return scanner;
}

void tree_sitter_mdl_external_scanner_destroy(void *payload) { free(payload); }

unsigned tree_sitter_mdl_external_scanner_serialize(void *payload, char *buffer) {
  memcpy(buffer, payload, sizeof(Scanner));
  return sizeof(Scanner);
}

void tree_sitter_mdl_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *scanner = payload;
  if (length == sizeof(Scanner)) {
    memcpy(scanner, buffer, sizeof(Scanner));
  } else {
    scanner->scalar_indent = -1;
    scanner->started = false;
  }
}

bool tree_sitter_mdl_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  Scanner *scanner = payload;
  // Every line token starts a line; in error recovery all symbols are valid, which this check also covers.
  if (lexer->get_column(lexer) != 0 || lexer->eof(lexer) || !valid_symbols[TEXT_START]) {
    return false;
  }

  bool first_line = !scanner->started;
  scanner->started = true;
  int16_t indent = 0;
  while (is_space(lexer->lookahead)) {
    indent += lexer->lookahead == '\t' ? 4 : 1;
    advance(lexer);
  }
  // The token is the indentation; everything after it is only looked at.
  lexer->mark_end(lexer);

  if (is_eol(lexer)) {
    lexer->result_symbol = BLANK_START;
    return true;
  }
  if (scanner->scalar_indent >= 0 && indent > scanner->scalar_indent) {
    lexer->result_symbol = TEXT_START;
    return true;
  }
  scanner->scalar_indent = -1;

  int32_t first = lexer->lookahead;
  if (first_line && valid_symbols[HEADER_START] && indent == 0 && is_alpha(first)) {
    lexer->result_symbol = HEADER_START;
    return true;
  }
  if (first == '#') {
    lexer->result_symbol = COMMENT_START;
    return true;
  }
  if (first == '-') {
    advance(lexer);
    if (is_space(lexer->lookahead) || is_eol(lexer)) {
      lexer->result_symbol = ITEM_START;
      return true;
    }
    lexer->result_symbol = TEXT_START;
    return true;
  }
  if (is_alpha(first) || first == '_') {
    bool scalar = false;
    switch (scan_keyed_line(lexer, indent > 0, &scalar)) {
      case LINE_FIELD:
        if (scalar) {
          scanner->scalar_indent = indent;
        }
        lexer->result_symbol = FIELD_START;
        return true;
      case LINE_SIGNATURE:
        lexer->result_symbol = SIGNATURE_START;
        return true;
      case LINE_TEXT:
        break;
    }
  }
  lexer->result_symbol = TEXT_START;
  return true;
}
