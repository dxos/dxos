//
// Copyright 2026 DXOS.org
//

import type * as Mdast from 'mdast';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { Leaf, Mark, type Node, type Plot, type Schema } from 'wordgard/doc';
import {
  Alignment,
  Blockquote,
  BulletList,
  Cell,
  Code,
  CodeBlock,
  CodeBlockLanguage,
  Emphasis,
  HeaderCell,
  Heading,
  HorizontalRule,
  Image,
  ImageAlt,
  LineBreak,
  Link,
  ListItem,
  OrderedList,
  Paragraph,
  Strikethrough,
  Strong,
  Table,
  TableRow,
} from 'wordgard/types';

import { ObjectEmbed, ObjectLink, createObjectNode, isObjectUrl } from '../objects.ts';
import { Frontmatter, TaskItem, documentSchema } from '../schema.ts';

// Built on first use, so importing the model costs nothing until markdown is parsed.
let processor: ReturnType<typeof createProcessor> | undefined;
const createProcessor = () => unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter, ['yaml']);

const codeMarks = Code.addToSet(Mark.none);

/** The text of an mdast subtree, as its label (`[label](url)`). */
const plainText = (node: Mdast.Node): string =>
  'value' in node && typeof node.value === 'string'
    ? node.value
    : 'children' in node && Array.isArray(node.children)
      ? node.children.map((child: Mdast.Node) => plainText(child)).join('')
      : '';

/** Code lines, as Wordgard holds them: `Code` text with a `LineBreak` between lines. */
const codeContent = (value: string): Node[] =>
  value.split('\n').flatMap((line, index) => {
    const text = line.length > 0 ? [Leaf.text(line, codeMarks)] : [];
    return index === 0 ? text : [LineBreak.withMarks(codeMarks), ...text];
  });

const markOf = (node: Mdast.PhrasingContent): Mark | undefined => {
  switch (node.type) {
    case 'strong':
      return Strong;
    case 'emphasis':
      return Emphasis;
    case 'delete':
      return Strikethrough;
    default:
      return undefined;
  }
};

/** The object image a paragraph consists of, which is an embed rather than inline content. */
const embedOf = (paragraph: Mdast.Paragraph): Mdast.Image | undefined => {
  const content = paragraph.children.filter((child) => !(child.type === 'text' && child.value.trim() === ''));
  const [only] = content;
  return content.length === 1 && only.type === 'image' && isObjectUrl(only.url) ? only : undefined;
};

/**
 * Parses markdown into a rich document of `schema` (the editor's by default).
 * Constructs Wordgard cannot hold (raw HTML, footnotes, definitions) are kept as their source text.
 */
export const fromMarkdown = (markdown: string, schema: Schema = documentSchema()): Plot.Doc => {
  const root = (processor ??= createProcessor()).parse(markdown);
  const source = (node: Mdast.Node): string =>
    markdown.slice(node.position?.start.offset ?? 0, node.position?.end.offset ?? 0);

  const inline = (nodes: readonly Mdast.PhrasingContent[], marks: Mark.Set): Node[] =>
    nodes.flatMap((node): Node[] => {
      const mark = markOf(node);
      if (mark && 'children' in node) {
        return inline(node.children, mark.addToSet(marks));
      }
      switch (node.type) {
        case 'text':
          return node.value.length > 0 ? [Leaf.text(node.value, marks)] : [];
        case 'inlineCode':
          return [Leaf.text(node.value, Code.addToSet(marks))];
        case 'break':
          return [LineBreak.withMarks(marks)];
        case 'link':
          return isObjectUrl(node.url)
            ? [createObjectNode(ObjectLink, { url: node.url, label: plainText(node) })]
            : inline(node.children, Link.of(node.url).addToSet(marks));
        case 'image':
          // An object embed is a block; inline, among other text, it keeps its source.
          return isObjectUrl(node.url)
            ? [Leaf.text(source(node), marks)]
            : [Image.of(node.url, node.alt ? ImageAlt.of(node.alt).addToSet(Mark.none) : Mark.none)];
        default:
          return [Leaf.text(source(node), marks)];
      }
    });

  const listItem = (item: Mdast.ListItem): Node => {
    const content = blocks(item.children);
    const tag =
      typeof item.checked === 'boolean' ? ListItem.withMarks(TaskItem.of(item.checked).addToSet(Mark.none)) : ListItem;
    return tag.create(content.length > 0 ? content : [Paragraph.create([])]);
  };

  const table = (node: Mdast.Table): Node => {
    const width = node.children[0]?.children.length ?? 0;
    const alignment = node.align?.map((align) =>
      align === 'center' ? Alignment.of('center') : align === 'right' ? Alignment.of('end') : undefined,
    );
    return Table.create(
      node.children.map((row, index) =>
        TableRow.create(
          Array.from({ length: width }, (_, col) => {
            const cell = index === 0 ? HeaderCell : Cell;
            const align = alignment?.[col];
            return (align ? cell.withMarks(align.addToSet(Mark.none)) : cell).create(
              inline(row.children[col]?.children ?? [], Mark.none),
            );
          }),
        ),
      ),
    );
  };

  const block = (node: Mdast.RootContent): Node[] => {
    switch (node.type) {
      case 'paragraph': {
        const embed = embedOf(node);
        return embed
          ? [createObjectNode(ObjectEmbed, { url: embed.url, label: embed.alt ?? '' })]
          : [Paragraph.create(inline(node.children, Mark.none))];
      }
      case 'heading':
        return [Heading.of(node.depth).create(inline(node.children, Mark.none))];
      case 'code': {
        const language = [node.lang, node.meta].filter(Boolean).join(' ');
        const tag = language ? CodeBlock.withMarks(CodeBlockLanguage.of(language).addToSet(Mark.none)) : CodeBlock;
        return [tag.create(codeContent(node.value))];
      }
      case 'yaml': {
        const marks = Frontmatter.of(true).addToSet(CodeBlockLanguage.of('yaml').addToSet(Mark.none));
        return [CodeBlock.withMarks(marks).create(codeContent(node.value))];
      }
      case 'blockquote':
        return [Blockquote.create(blocks(node.children))];
      case 'thematicBreak':
        return [HorizontalRule];
      case 'list':
        return [(node.ordered ? OrderedList.of(node.start ?? 1) : BulletList).create(node.children.map(listItem))];
      case 'table':
        return [table(node)];
      default:
        return [Paragraph.create([Leaf.text(source(node))])];
    }
  };

  const blocks = (nodes: readonly Mdast.RootContent[]): Node[] => nodes.flatMap(block);

  const content = blocks(root.children);
  return schema.doc(content.length > 0 ? content : [Paragraph.create([])]);
};
