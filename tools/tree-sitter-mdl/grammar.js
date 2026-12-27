//
// Copyright 2026 DXOS.org
//

/**
 * Tree-sitter grammar for the body of a DEUS ```mdl fence: a header line `<type> [<id>][: <title>]`, then indented
 * `key[?]: value` fields, `name(params) → Type` op signatures, `- item` lines, `#` comments and prose. The external
 * scanner classifies each line before it is parsed, since only a look at the whole line tells a field or a signature
 * from prose, and a `key: |` block scalar makes the deeper lines below it prose whatever they look like.
 */

/** A punctuation token that takes the whitespace around it, so a signature needs no space tokens and no lookahead. */
const padded = (before, text, after) =>
  alias(token(new RegExp(`${before ? '[ \\t]*' : ''}${text}${after ? '[ \\t]*' : ''}`)), text.replace(/\\/g, ''));

/** One or more `rule`s joined by `separator`. */
const sep = (rule, separator) => seq(rule, repeat(seq(separator, rule)));

module.exports = grammar({
  name: 'mdl',

  extras: () => [],

  externals: ($) => [
    $._header_start,
    $._field_start,
    $._comment_start,
    $._item_start,
    $._text_start,
    $._blank_start,
    $._signature_start,
  ],

  rules: {
    block: ($) => seq(optional($.header), repeat($._line)),

    // `<type> [<id>] [<label>][: <title> | # comment]`; specs also write `type Repo  # note` and `scenario X operation`.
    header: ($) =>
      seq(
        $._header_start,
        field('type', $.block_type),
        optional(field('id', alias($._header_id, $.identifier))),
        optional(field('label', $.label)),
        optional(
          choice(
            seq(alias($._header_colon, ':'), optional($._space), optional(field('title', $.title))),
            alias($._header_comment, $.comment),
          ),
        ),
        $._eol,
      ),

    // The id and label tokens carry their leading whitespace, so the id wins over a label that starts at the same place.
    _header_id: () => token(prec(2, /[ \t]+[^\s:#]+/)),
    label: () => token(prec(1, /[ \t]+[^\s:#][^\n:#]*/)),
    _header_colon: () => token(/[ \t]*:/),
    _header_comment: () => token(/[ \t]*#[^\n]*/),

    _line: ($) => choice($.field, $.signature, $.comment_line, $.list_item, $.text_line, $._blank_line),

    field: ($) =>
      seq(
        $._field_start,
        field('key', $.key),
        optional(seq($._space, field('id', $.identifier))),
        optional('?'),
        ':',
        optional(field('value', $.value)),
        $._eol,
      ),

    // An op of a service or component: `name[?][(params)] → Type [# comment]`. The scanner admits a line here only
    // when all of it parses, so prose such as `req F-1.1: A → B` stays a field and `Debug → Generate objects.` prose.
    signature: ($) =>
      seq(
        $._signature_start,
        field('name', $.name),
        optional('?'),
        optional(field('parameters', $.parameters)),
        $.arrow,
        field('return_type', $._type),
        optional(seq($._space, optional($.comment))),
        $._eol,
      ),

    parameters: ($) =>
      seq(padded(false, '\\(', true), optional(sep($.parameter, padded(true, ',', true))), padded(true, '\\)', false)),

    parameter: ($) => $._typed_name,

    // The type is optional, as in `addItem(anchor, position?)` or the shorthand record `{ deviceKey, kind }`.
    _typed_name: ($) =>
      seq(field('name', $.name), optional('?'), optional(seq(padded(true, ':', true), field('type', $._type)))),

    _type: ($) => choice($.union_type, $.function_type, $._member_type),

    // A function type's return type runs to the end of the type, so it is never followed by a suffix or a union member.
    _member_type: ($) => choice($.type_identifier, $.generic_type, $.record_type, $.array_type, $.optional_type),

    union_type: ($) => seq($._member_type, repeat1(seq(padded(true, '\\|', true), $._member_type))),

    function_type: ($) => seq(field('parameters', $.parameters), $.arrow, field('return_type', $._type)),

    generic_type: ($) => seq($.type_identifier, $.type_arguments),

    type_arguments: ($) =>
      seq(padded(false, '<', true), sep($._type, padded(true, ',', true)), padded(true, '>', false)),

    array_type: ($) => seq($._member_type, '[', ']'),

    optional_type: ($) => seq($._member_type, '?'),

    record_type: ($) =>
      seq(
        padded(false, '\\{', true),
        optional(sep($.record_field, choice(padded(true, ',', true), padded(true, ';', true)))),
        padded(true, '\\}', false),
      ),

    record_field: ($) => $._typed_name,

    arrow: () => token(/[ \t]*(→|->)[ \t]*/),

    comment_line: ($) => seq($._comment_start, $.comment, $._eol),

    list_item: ($) => seq($._item_start, '-', optional(field('value', $.value)), $._eol),

    text_line: ($) => seq($._text_start, $.text, $._eol),

    _blank_line: ($) => seq($._blank_start, optional($._space), $._eol),

    // A value is inline tokens; a `#` comment counts only after whitespace, as in YAML, so `pull/1#r2` stays whole.
    value: ($) => repeat1(choice($._inline, alias('#', $.word), seq($._space, optional($.comment)))),

    // Prose: a block scalar's body, or a line that is neither a field nor an item. `#` is text here.
    text: ($) => repeat1(choice($._inline, $._space, alias('#', $.word))),

    _inline: ($) =>
      choice(
        $.source_key,
        $.spec_ref,
        $.actor,
        $.number,
        $.word,
        alias('|', $.operator),
        alias(choice('[', ']'), $.bracket),
        alias(',', $.delimiter),
        alias(/[:?]/, $.word),
      ),

    name: () => /[A-Za-z_]\w*(-\w+)*/,
    type_identifier: () => /[A-Za-z_]\w*(\.[A-Za-z_]\w*)*/,

    block_type: () => /[A-Za-z][\w-]*/,
    identifier: () => /[A-Za-z0-9$][\w.$-]*/,
    key: () => /[A-Za-z_][\w-]*/,
    title: () => /[^\n]+/,
    comment: () => /#[^\n]*/,

    // A `github:owner/repo/path[#fragment]` key, as deus `SOURCE_KEY_PATTERN` matches it, less a sentence's final period.
    source_key: () => token(prec(3, /github:[\w.-]+\/[\w.-]+\/[\w./@+-]*[\w/@+-](#[\w$.-]*[\w$])?/)),
    // A `<spec id>#<item>` reference, as deus `refs.ts` matches it.
    spec_ref: () => token(prec(2, /[a-z][a-z0-9-]*(\.[a-zA-Z0-9-]+)+#[\w$.-]*\w/)),
    // The `user:` or `agent:` of a decision's actor.
    actor: () => token(prec(2, /(user|agent):[^\s,\]]+/)),
    number: () => token(prec(1, /\d+(\.\.\d+)?/)),
    word: () => /[^\s\[\],|#:?]+/,

    _space: () => /[ \t]+/,
    _eol: () => /\r?\n/,
  },
});
