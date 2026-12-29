//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { createContext, useCallback, useContext, useMemo } from 'react';

import { type Obj } from '@dxos/echo';
import * as Button from '@dxos/react-ui/Button';
import * as Menu from '@dxos/react-ui/Menu';
import * as Tag from '@dxos/react-ui/Tag';
import { Tagging, TagIndex } from '@dxos/schema';

/** A label a user can put on a mapped row. */
export type Label = {
  /** The URI of the label's `Tag` object. */
  uri: string;
  label: string;
  hue: Tag.TagHue;
};

/**
 * Where stars and labels on mapped rows live. A row belongs to another system's database and cannot
 * carry them, so they are memberships in a tag index the space replicates, keyed by the row's object id.
 */
export type Annotations = {
  index: TagIndex.TagIndex;
  /** The URI of the canonical starred tag. */
  starred: string;
  labels: readonly Label[];
};

export const AnnotationsContext = createContext<Annotations | undefined>(undefined);

const NO_TAGS = Atom.make<string[]>(() => []);
const NO_IDS = Atom.make<readonly string[]>(() => []);

/** The labels on one object, and a toggle for each tag; reads the tag index, never the object. */
export const useAnnotations = (object: Obj.Unknown) => {
  const annotations = useContext(AnnotationsContext);
  const atom = useMemo(
    () => (annotations ? TagIndex.atom(annotations.index)(object.id) : NO_TAGS),
    [annotations, object.id],
  );
  const uris = useAtomValue(atom);
  const toggle = useCallback(
    (uri: string) => {
      if (!annotations) {
        return;
      }
      if (uris.includes(uri)) {
        Tagging.unset(object, uri, { index: annotations.index });
      } else {
        Tagging.set(object, uri, { index: annotations.index });
      }
    },
    [annotations, object, uris],
  );
  return {
    enabled: !!annotations,
    starred: !!annotations && uris.includes(annotations.starred),
    labels: annotations?.labels.filter((label) => uris.includes(label.uri)) ?? [],
    available: annotations?.labels ?? [],
    uris,
    toggle,
    toggleStar: () => annotations && toggle(annotations.starred),
  };
};

/** The ids of the starred objects, which change as stars are set; none without annotations. */
export const useStarredIds = (annotations?: Annotations): readonly string[] => {
  const atom = useMemo(
    () => (annotations ? TagIndex.taggedIdsAtom(annotations.index, annotations.starred) : NO_IDS),
    [annotations],
  );
  return useAtomValue(atom);
};

type StarButtonProps = {
  object: Obj.Unknown;
  name: string;
};

export const StarButton = ({ object, name }: StarButtonProps) => {
  const { enabled, starred, toggleStar } = useAnnotations(object);
  if (!enabled) {
    return null;
  }
  return (
    <Button.Root
      variant='ghost'
      iconOnly
      icon={starred ? 'ph--star--fill' : 'ph--star--regular'}
      label={starred ? `Remove star from ${name}` : `Star ${name}`}
      data-testid='orm.star'
      onClick={(event) => {
        event.stopPropagation();
        toggleStar();
      }}
    />
  );
};

type LabelMenuItemsProps = {
  object: Obj.Unknown;
};

/** One menu item per label; choosing it puts the label on the object or takes it off. */
export const LabelMenuItems = ({ object }: LabelMenuItemsProps) => {
  const { available, uris, toggle } = useAnnotations(object);
  return (
    <>
      {available.map((label) => (
        <Menu.Item
          key={label.uri}
          item={{
            value: label.uri,
            label: label.label,
            icon: uris.includes(label.uri) ? 'ph--check-square--regular' : 'ph--square--regular',
          }}
          onClick={() => toggle(label.uri)}
        />
      ))}
    </>
  );
};

type LabelTagsProps = {
  object: Obj.Unknown;
  /** Stands the first tag off from a title before it, which a row cuts short right at the tag. */
  inset?: boolean;
};

export const LabelTags = ({ object, inset }: LabelTagsProps) => {
  const { labels } = useAnnotations(object);
  return (
    <>
      {labels.map((label, index) => (
        <Tag.Tag
          key={label.uri}
          hue={label.hue}
          classNames={inset && index === 0 ? 'ms-2' : undefined}
          data-testid='orm.label'
        >
          {label.label}
        </Tag.Tag>
      ))}
    </>
  );
};
