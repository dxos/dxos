// Copyright 2025 DXOS.org

import * as Cause from 'effect/Cause';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppAnnotation from '@dxos/app-toolkit/AppAnnotation';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as Operation from '@dxos/compute/Operation';
import { Annotation, Database, Obj, Ref } from '@dxos/echo';
import { Space } from '@dxos/halo';
import { log } from '@dxos/log';
import { Migrations, MigrationVersionAnnotation } from '@dxos/migrations';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { EdgeReplicationSetting } from '@dxos/protocols/buf/dxos/echo/metadata_pb';
import { MembershipPolicy } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { hues } from '@dxos/ui-types';
import { iconValues } from '@dxos/ui-types';

import { SpaceCapabilities, SpaceEvents, SpaceOperation } from '#types';

import { SpaceNotReadyError, TemplateApplyError, TemplateNotFoundError } from '../errors.ts';
import { getTemplateIcon } from '../util/index.ts';

/** Bounds how long space creation waits for the new space's properties object to become available. */
const SPACE_READY_TIMEOUT = Duration.seconds(10);

const handler: Operation.WithHandler<typeof SpaceOperation.Create> = SpaceOperation.Create.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({
      name,
      hue: hue_,
      icon: icon_,
      private: isPrivate,
      edgeReplication,
      template,
      origin: origin_,
    }) {
      // EDGE has no client: HALO's space service creates the space there, for the invocation's caller. Templates need
      // the template plugins, which only Composer runs.
      const [client] = yield* Capability.getAll(ClientCapabilities.Client);
      if (!client) {
        if (template) {
          return yield* Effect.fail(new TemplateNotFoundError({ context: { template } }));
        }
        const info = yield* Space.create({
          ...(name === undefined ? {} : { name }),
          ...(hue_ === undefined ? {} : { hue: hue_ }),
          ...(icon_ === undefined ? {} : { icon: icon_ }),
          membershipPolicy: isPrivate ? 'locked' : 'invite',
        });
        return { id: info.id, subject: [] };
      }

      // Resolved before the space exists: the form is uncontrolled, so it keeps the template's id,
      // name, icon and hue even if the contributing plugin deactivates while the dialog is open.
      // Matching afterwards would create a space styled as a template and silently leave it empty.
      if (template) {
        yield* Plugin.activate(ActivationEvents.SpaceTemplatesRequested);
      }
      const templates = template ? yield* Capability.getAll(AppCapabilities.SpaceTemplate) : [];
      const match = template ? templates.find(({ id }) => id === template) : undefined;
      if (template && !match) {
        return yield* Effect.fail(new TemplateNotFoundError({ context: { template } }));
      }

      const hue = hue_ ?? match?.hue ?? hues[Math.floor(Math.random() * hues.length)];
      const icon = icon_ ?? getTemplateIcon(match) ?? iconValues[Math.floor(Math.random() * iconValues.length)];

      // The invoker attributes the operation (`user` from the app's UI), and the client cannot read Effect context.
      const origin = origin_ ?? (yield* Database.Origin);
      const space = yield* Effect.promise(() =>
        client.spaces.create(
          {
            name: name ?? match?.label,
            hue,
            icon,
          },
          // Membership policy is written into the genesis credential and cannot be changed later.
          { membershipPolicy: isPrivate ? MembershipPolicy.LOCKED : MembershipPolicy.INVITE, origin },
        ),
      );
      if (edgeReplication) {
        // Best-effort, and deliberately not fatal: the preference is committed on the host and
        // converges on its own, so only the local snapshot can fail here — and failing the operation
        // on that discards a space that already exists.
        yield* Effect.tryPromise(() =>
          space.internal.setEdgeReplicationPreference(EdgeReplicationSetting.ENABLED),
        ).pipe(Effect.catch((error) => Effect.sync(() => log.catch(error))));
      }
      yield* Effect.tryPromise({
        try: () => space.waitUntilReady(),
        catch: SpaceNotReadyError.wrap(),
      }).pipe(
        Effect.timeoutOrElse({ duration: SPACE_READY_TIMEOUT, orElse: () => Effect.fail(new SpaceNotReadyError()) }),
      );

      const collection = AppAnnotation.addRootCollection(space.db);
      Obj.update(space.properties, (properties) => {
        Annotation.set(properties, AppAnnotation.RootCollectionAnnotation, Ref.make(collection));
        if (match) {
          Annotation.set(properties, AppAnnotation.SpaceTemplateAnnotation, match.id);
        }
        if (Migrations.targetVersion) {
          Annotation.set(properties, MigrationVersionAnnotation, Migrations.targetVersion);
        }
      });

      // After the root collection exists, so a template writes into a space the navtree can reach.
      // A failure here is held rather than thrown: the space is already created and still needs its
      // callbacks to run, so it is reported once initialization below is complete.
      const applyError = match
        ? yield* Operation.invoke(
            SpaceOperation.ApplyTemplate,
            { template: match.id, space },
            { spaceId: space.id },
          ).pipe(
            Effect.as(undefined),
            Effect.catchCause((cause) =>
              Cause.hasInterruptsOnly(cause)
                ? Effect.interrupt
                : Effect.succeed(
                    new TemplateApplyError({ context: { template, spaceId: space.id }, cause: Cause.squash(cause) }),
                  ),
            ),
          )
        : undefined;

      yield* Plugin.activate(SpaceEvents.SpaceCreated);
      const onCreateSpaceCallbacks = yield* Capability.getAll(SpaceCapabilities.OnCreateSpace);
      yield* Effect.all(
        onCreateSpaceCallbacks.map((onCreateSpace) =>
          onCreateSpace({ space, isDefault: false, rootCollection: collection }),
        ),
      );

      // Reported only now: the space and its callbacks are complete, so the caller gets a real
      // failure to surface rather than a success naming a template that never wrote anything.
      if (applyError) {
        log.catch(applyError);
        return yield* Effect.fail(applyError);
      }

      return { id: space.id, subject: [GraphPath.getSpaceHomePath(space.id)], space };
    }),
  ),
);
export default handler;
