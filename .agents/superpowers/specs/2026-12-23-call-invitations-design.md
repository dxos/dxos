# Call invitations — design

Status: draft for review. The UI is built as stories (`plugins/plugin-calls/components/CallInvite`); the
invitation is not wired. **New meeting** is built, and the chat story is `stories/stories-brain/ChannelCall`.

## Intent

You are in a call, or about to start one, and want a colleague in it now. Today they have to be told by other means and
then find the right channel or meeting themselves. An invitation should ring them in Composer, and one click should put
them in the call.

## Where a call starts

- **New meeting:** the create-object dialog, or the + of the sidebar's Meetings section. It opens on the Call tab.
- **A chat channel:** *Start video call* in its toolbar. The channel is the room, and the chat moves beside the call.
- **A calendar event:** *Create meeting*, then *Open meeting*, as today.

## Goals

- Invite any member of the call's space from the lobby or from inside the call.
- The invited person sees a toast with **Join**, on every device they have open.
- Join opens the object the call belongs to and joins its room.
- An invitation nobody answered stays in the notifications panel and says whether the call is still on.

## Non-goals

- People outside the space: they cannot read the meeting. This is the next piece (share link that opens the call).
- Ringing a device on which Composer is closed (push notifications).
- Preselecting calendar attendees. Synced attendees may carry only an email, and a member's identity has no email to
  match it with.
- Calling a person directly: a call starts from a meeting or a channel (Rich, 2026-12-23).
- Declining with a reply, and telling the inviter that somebody declined.

## Types

A call invitation is an ordinary inbox `Message`, as a space invitation is. It lives beside it in `@dxos/types`.

```ts
// CallInvitationMessage.ts
export const CALL_INVITATION_ROLE = 'org.dxos.role.callInvitation';

export const Data = Schema.Struct({
  /** The call's room: the absolute URI of the object it belongs to (a meeting or a channel). */
  roomId: Schema.String,
  /** The object's label when it was sent, since the recipient's copy may not be loaded. */
  title: Schema.optional(Schema.String),
});

make({ sender, roomId, title, created }): Message.Message
match(message): Option.Option<Data>
```

```ts
// CallOperation.ts (plugin-calls)
export const Invite = Operation.make({
  input: Schema.Struct({ roomId: Schema.String, recipientDids: Schema.Array(Schema.String) }),
  output: Schema.Struct({
    sent: Schema.Array(Schema.String),
    failed: Schema.Array(Schema.Struct({ did: Schema.String, reason: Schema.Literals(['account-required', 'send-failed']) })),
  }),
});

/** Opens the room's object and joins its call, leaving any other call first. */
export const Join = Operation.make({ input: Schema.Struct({ roomId: Schema.String }), output: Schema.Void });
```

```ts
// AppCapabilities.ts (app-toolkit), many contributors
/** Announces a message as it arrives; the messenger asks each contributor and knows nothing about calls. */
export type InboxAnnouncer = Readonly<{
  /** How long after sending the message is still worth announcing. */
  maxAge: number;
  announce: (message: Message.Message) => Option.Option<LayoutOperation.Toast>;
}>;
```

## Flow

![Message flow](diagrams/2026-12-23-call-invitations.dx.svg)

1. **Invite** sends one message per person through `AppCapabilities.InboxSender`.
2. The recipient's messenger stores it in the notifications feed, as it does today.
3. Each open device sees the new feed message. If it is unread and younger than `maxAge` (45 s), the device shows the
   toast from the calls plugin's announcer and plays a ring once. No sound plays while the person is in another call.
4. **Join** or **Dismiss** marks the message read. Read state replicates, so the toast closes on the other devices.
5. **Join** invokes `CallOperation.Join`.

Space invitations keep today's rule: only the device that stored the message shows a toast. Calls differ because the
device that happens to store the message may not be the one in front of the person.

## UI

- **Invite button** in the call toolbar, beside the participant count, in the lobby and in the call.
- **Popover:** the space's members except you and agents, online first. Tick people, then **Invite**. After sending, a
  row reads *Invited*, then *In call* once they are on the roster, or *Not delivered*.
- **Toast:** "Alice is calling", the meeting's name, **Join**, close.
- **Notification tile:** while the room has participants, *Join*, or *Open* if you are already in it; once it is empty,
  "Call ended" and *Open*. It does not say "missed", because nothing records whether you attended. The count comes from
  `CallManager.peek`, once when the panel opens, because calls-service is rate limited.

## Failure cases

| Case | Behaviour |
| --- | --- |
| The inviter has no EDGE account | The row reads *Not delivered*; the popover says that an account is needed. |
| The recipient has not got the meeting yet | Join waits for it to replicate, with a pending toast, then gives up after 10 s with an error toast. |
| The recipient is in another call | Join leaves that call first, as joining already does. |
| The recipient does not have the calls plugin | The message still reads as text in the notifications panel. |
| The same person is invited twice | The toast is keyed by room, so the second replaces the first. |

## Approaches

1. **Inbox message (recommended).** Reuses signed delivery, the contact check, storage and read state. It only reaches
   contacts, which every space member is.
2. **An ECHO object in the shared space.** Needs no EDGE account, but every member would replicate every invitation, and
   the recipient's space must be open to notice it.
3. **Ephemeral space broadcast.** Fastest, but a device that is offline for a moment misses the call with no trace.

## Testing

- Unit: `make`/`match` round trip; `Invite` reports each failure; the announcer ignores old and read messages.
- Two clients over `MemoryEdgeInbox` (as `Messenger.stories` does): invite, toast, Join, and the toast closing on the
  second device.
- In Composer: two profiles against the dev EDGE, a real call.

## To decide

1. Ring time: 45 s is a guess.
2. Inviting from the lobby does not join you to the call. The alternative is one **Invite and join** button.
