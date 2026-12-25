# Note 8: plugin / container / component

Every container in `packages/plugins/*/src/containers` and the components it renders: 341 containers, 642 rows. 241 rows are a component of the plugin itself, 369 are a component from a shared package, and 32 containers render neither.

- **Path.** `plugin/container/component`, linked to the container. The component is `-` when the container renders only layout, text and buttons, or hands over to another container.
- **From.** `own` is a component in the same plugin; otherwise the shared package.
- **Built on.** For an `own` component, the shared components it reaches through the other components of the plugin.
- **Shape.** The kind of container, as classified in [note 7](7-layout.md).

Left out: layout and chrome (`Panel`, `Layout`, `ScrollArea`, `Toolbar`, `Menu`, `Button`, `Icon`), and context providers. The table comes from a script that reads the JSX, so a component chosen at run time, such as whatever a `Surface` resolves to, is not in it.

## plugin-agent

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-agent/AgentActivity/-](../../../../packages/plugins/plugin-agent/src/containers/AgentActivity/AgentActivity.tsx) |  |  | dashboard |
| [plugin-agent/AgentEmailSetup/EmailChannelProperties](../../../../packages/plugins/plugin-agent/src/containers/AgentEmailSetup/AgentEmailSetup.tsx) | own | Form (form) | form |
| [plugin-agent/AgentKnowledge/-](../../../../packages/plugins/plugin-agent/src/containers/AgentKnowledge/AgentKnowledge.tsx) |  |  | dashboard |
| [plugin-agent/AgentPrivateChat/Surface](../../../../packages/plugins/plugin-agent/src/containers/AgentPrivateChat/AgentPrivateChat.tsx) | app-framework |  | delegate |
| [plugin-agent/AgentState/-](../../../../packages/plugins/plugin-agent/src/containers/AgentState/AgentState.tsx) |  |  | dashboard |
| [plugin-agent/AgentsPanel/AgentList](../../../../packages/plugins/plugin-agent/src/containers/AgentsPanel/AgentsPanel.tsx) | own | Listbox (list) | list |
| [plugin-agent/AgentsPanel/Form](../../../../packages/plugins/plugin-agent/src/containers/AgentsPanel/AgentsPanel.tsx) | react-ui-form |  | list |
| [plugin-agent/AgentsSettings/Form](../../../../packages/plugins/plugin-agent/src/containers/AgentsSettings/AgentsSettings.tsx) | react-ui-form |  | settings |
| [plugin-agent/AgentsSettings/Listbox](../../../../packages/plugins/plugin-agent/src/containers/AgentsSettings/AgentsSettings.tsx) | react-ui-list |  | settings |
| [plugin-agent/BrainStore/-](../../../../packages/plugins/plugin-agent/src/containers/BrainStore/BrainStore.tsx) |  |  | widget |
| [plugin-agent/EmailChannelProperties/EmailChannelSettings](../../../../packages/plugins/plugin-agent/src/containers/EmailChannelProperties/EmailChannelProperties.tsx) | own | Form (form) | form |
| [plugin-agent/ProfileProperties/ProfileGraph](../../../../packages/plugins/plugin-agent/src/containers/ProfileProperties/ProfileProperties.tsx) | own | Listbox (list) | widget |

## plugin-animator

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-animator/AnimatorArticle/AnimationPlayer](../../../../packages/plugins/plugin-animator/src/containers/AnimatorArticle/AnimatorArticle.tsx) | own | TimelineBar (animation) | widget |

## plugin-assistant

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-assistant/AgentArticle/InstructionsEditor](../../../../packages/plugins/plugin-assistant/src/containers/AgentArticle/AgentArticle.tsx) | plugin-routine |  | widget |
| [plugin-assistant/AgentProperties/-](../../../../packages/plugins/plugin-assistant/src/containers/AgentProperties/AgentProperties.tsx) |  |  | form |
| [plugin-assistant/AssistantSettings/Form](../../../../packages/plugins/plugin-assistant/src/containers/AssistantSettings/AssistantSettings.tsx) | react-ui-form |  | settings |
| [plugin-assistant/AssistantSettings/Combobox](../../../../packages/plugins/plugin-assistant/src/containers/AssistantSettings/AssistantSettings.tsx) | react-ui |  | settings |
| [plugin-assistant/ChatArticle/Chat](../../../../packages/plugins/plugin-assistant/src/containers/ChatArticle/ChatArticle.tsx) | own | ChatThread (assistant), Outline (feed), Surface, TaskList (task), TaskQuestion (task), ThreadCardFlow (assistant), ToolWidget (assistant), ChatStatus (chat), Listbox (list), ChatStatusIndicator (chat), ChatEditor (chat), Matrix (experimental) | chat |
| [plugin-assistant/ChatCard/Card](../../../../packages/plugins/plugin-assistant/src/containers/ChatCard/ChatCard.tsx) | react-ui |  | card |
| [plugin-assistant/ChatCompanion/ChatArticle](../../../../packages/plugins/plugin-assistant/src/containers/ChatCompanion/ChatCompanion.tsx) | own | ChatThread (assistant), Outline (feed), Surface, TaskList (task), TaskQuestion (task), ThreadCardFlow (assistant), ToolWidget (assistant), ChatStatus (chat), Listbox (list), ChatStatusIndicator (chat), ChatEditor (chat), Matrix (experimental) | chat |
| [plugin-assistant/ChatDialog/Chat](../../../../packages/plugins/plugin-assistant/src/containers/ChatDialog/ChatDialog.tsx) | own | ChatThread (assistant), Outline (feed), Surface, TaskList (task), TaskQuestion (task), ThreadCardFlow (assistant), ToolWidget (assistant), ChatStatus (chat), Listbox (list), ChatStatusIndicator (chat), ChatEditor (chat), Matrix (experimental) | dialog |
| [plugin-assistant/ChatDialog/ChatDialog](../../../../packages/plugins/plugin-assistant/src/containers/ChatDialog/ChatDialog.tsx) | react-ui-chat |  | dialog |
| [plugin-assistant/IntegrationPrompt/ConnectorAuthMenu](../../../../packages/plugins/plugin-assistant/src/containers/IntegrationPrompt/IntegrationPrompt.tsx) | own |  | card |
| [plugin-assistant/ObjectCardSurface/-](../../../../packages/plugins/plugin-assistant/src/containers/ObjectCardSurface/ObjectCardSurface.tsx) |  |  | card |
| [plugin-assistant/PluginPrompt/-](../../../../packages/plugins/plugin-assistant/src/containers/PluginPrompt/PluginPrompt.tsx) |  |  | card |
| [plugin-assistant/PluginUrlPrompt/-](../../../../packages/plugins/plugin-assistant/src/containers/PluginUrlPrompt/PluginUrlPrompt.tsx) |  |  | card |
| [plugin-assistant/QuestionCard/Card](../../../../packages/plugins/plugin-assistant/src/containers/QuestionCard/QuestionCard.tsx) | react-ui |  | card |
| [plugin-assistant/QuestionCard/TaskQuestion](../../../../packages/plugins/plugin-assistant/src/containers/QuestionCard/QuestionCard.tsx) | react-ui-task |  | card |
| [plugin-assistant/QuestionSurface/QuestionCard](../../../../packages/plugins/plugin-assistant/src/containers/QuestionSurface/QuestionSurface.tsx) | own | Card, TaskQuestion (task) | card |
| [plugin-assistant/QuestionSurface/Card](../../../../packages/plugins/plugin-assistant/src/containers/QuestionSurface/QuestionSurface.tsx) | react-ui |  | card |
| [plugin-assistant/SpaceAssistantSettings/Form](../../../../packages/plugins/plugin-assistant/src/containers/SpaceAssistantSettings/SpaceAssistantSettings.tsx) | react-ui-form |  | settings |
| [plugin-assistant/SpaceHomePrompt/ChatPrompt](../../../../packages/plugins/plugin-assistant/src/containers/SpaceHomePrompt/SpaceHomePrompt.tsx) | own | ChatStatus (chat), Listbox (list), Surface, ChatStatusIndicator (chat), ChatEditor (chat), Matrix (experimental) | chat |
| [plugin-assistant/SpaceHomeSuggestions/Card](../../../../packages/plugins/plugin-assistant/src/containers/SpaceHomeSuggestions/SpaceHomeSuggestions.tsx) | react-ui |  | gallery |
| [plugin-assistant/ThreadCard/ThreadCard](../../../../packages/plugins/plugin-assistant/src/containers/ThreadCard/ThreadCard.tsx) | react-ui-assistant |  | card |
| [plugin-assistant/TracePanel/TracePanel](../../../../packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx) | react-ui-trace |  | list |
| [plugin-assistant/TriggerStatus/Popover](../../../../packages/plugins/plugin-assistant/src/containers/TriggerStatus/TriggerStatus.tsx) | react-ui |  | chrome |
| [plugin-assistant/TriggerStatus/StatusBar](../../../../packages/plugins/plugin-assistant/src/containers/TriggerStatus/TriggerStatus.tsx) | plugin-status-bar |  | chrome |

## plugin-atproto

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-atproto/AtprotoCompanion/-](../../../../packages/plugins/plugin-atproto/src/containers/AtprotoCompanion/AtprotoCompanion.tsx) |  |  | list |
| [plugin-atproto/PdsBrowser/OrderedList](../../../../packages/plugins/plugin-atproto/src/containers/PdsBrowser/PdsBrowser.tsx) | react-ui-list |  | master-detail |
| [plugin-atproto/PdsBrowser/Surface](../../../../packages/plugins/plugin-atproto/src/containers/PdsBrowser/PdsBrowser.tsx) | app-framework |  | master-detail |
| [plugin-atproto/PdsBrowser/JsonHighlighter](../../../../packages/plugins/plugin-atproto/src/containers/PdsBrowser/PdsBrowser.tsx) | react-ui-syntax-highlighter |  | master-detail |

## plugin-autocue

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-autocue/AutocueArticle/BundlePlayer](../../../../packages/plugins/plugin-autocue/src/containers/AutocueArticle/AutocueArticle.tsx) | own |  | widget |
| [plugin-autocue/AutocueCompanion/BundleView](../../../../packages/plugins/plugin-autocue/src/containers/AutocueCompanion/AutocueCompanion.tsx) | own |  | widget |

## plugin-bitcoin

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-bitcoin/AddAccountDialog/Dialog](../../../../packages/plugins/plugin-bitcoin/src/containers/AddAccountDialog/AddAccountDialog.tsx) | react-ui |  | dialog |
| [plugin-bitcoin/AddAccountDialog/Form](../../../../packages/plugins/plugin-bitcoin/src/containers/AddAccountDialog/AddAccountDialog.tsx) | react-ui-form |  | dialog |

## plugin-blogger

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-blogger/PostArticle/Surface](../../../../packages/plugins/plugin-blogger/src/containers/PostArticle/PostArticle.tsx) | app-framework |  | delegate |
| [plugin-blogger/PublicationArticle/PostCard](../../../../packages/plugins/plugin-blogger/src/containers/PublicationArticle/PublicationArticle.tsx) | own | Card | gallery |
| [plugin-blogger/PublicationArticle/ObjectForm](../../../../packages/plugins/plugin-blogger/src/containers/PublicationArticle/PublicationArticle.tsx) | react-ui-form |  | gallery |
| [plugin-blogger/PublicationArticle/Masonry](../../../../packages/plugins/plugin-blogger/src/containers/PublicationArticle/PublicationArticle.tsx) | react-ui-masonry |  | gallery |
| [plugin-blogger/PublicationArticle/Surface](../../../../packages/plugins/plugin-blogger/src/containers/PublicationArticle/PublicationArticle.tsx) | app-framework |  | gallery |
| [plugin-blogger/PublicationArticle/AlertDialog](../../../../packages/plugins/plugin-blogger/src/containers/PublicationArticle/PublicationArticle.tsx) | react-ui |  | gallery |

## plugin-board

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-board/BoardArticle/Board](../../../../packages/plugins/plugin-board/src/containers/BoardArticle/BoardArticle.tsx) | react-ui-board |  | board |
| [plugin-board/BoardArticle/Surface](../../../../packages/plugins/plugin-board/src/containers/BoardArticle/BoardArticle.tsx) | app-framework |  | board |
| [plugin-board/BoardArticle/ObjectPicker](../../../../packages/plugins/plugin-board/src/containers/BoardArticle/BoardArticle.tsx) | react-ui-form |  | board |

## plugin-bookmarks

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-bookmarks/BookmarkArticle/Summary](../../../../packages/plugins/plugin-bookmarks/src/containers/BookmarkArticle/BookmarkArticle.tsx) | own | Editor (editor) | detail |
| [plugin-bookmarks/BookmarkArticle/Card](../../../../packages/plugins/plugin-bookmarks/src/containers/BookmarkArticle/BookmarkArticle.tsx) | react-ui |  | detail |
| [plugin-bookmarks/BookmarkCard/Card](../../../../packages/plugins/plugin-bookmarks/src/containers/BookmarkCard/BookmarkCard.tsx) | react-ui |  | card |

## plugin-brain

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-brain/FactsCompanion/FactViewer](../../../../packages/plugins/plugin-brain/src/containers/FactsCompanion/FactsCompanion.tsx) | react-ui-rdf |  | list |
| [plugin-brain/MemoryArticle/AlertDialog](../../../../packages/plugins/plugin-brain/src/containers/MemoryArticle/MemoryArticle.tsx) | react-ui |  | tabs |
| [plugin-brain/MemoryArticle/SyntaxHighlighter](../../../../packages/plugins/plugin-brain/src/containers/MemoryArticle/MemoryArticle.tsx) | react-ui-syntax-highlighter |  | tabs |
| [plugin-brain/PipelineCompanion/Scene2DView](../../../../packages/plugins/plugin-brain/src/containers/PipelineCompanion/PipelineCompanion.tsx) | react-ui-canvas |  | widget |

## plugin-budget

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-budget/PromptBudget/BudgetStrip](../../../../packages/plugins/plugin-budget/src/containers/PromptBudget/PromptBudget.tsx) | own | Popover | chrome |
| [plugin-budget/TaskBudget/BudgetChip](../../../../packages/plugins/plugin-budget/src/containers/TaskBudget/TaskBudget.tsx) | own | Popover | chrome |
| [plugin-budget/ToolCallCost/CostBadge](../../../../packages/plugins/plugin-budget/src/containers/ToolCallCost/ToolCallCost.tsx) | own |  | chrome |
| [plugin-budget/ToolRunCost/CostBadge](../../../../packages/plugins/plugin-budget/src/containers/ToolRunCost/ToolRunCost.tsx) | own |  | chrome |

## plugin-calls

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-calls/CallArticle/Call](../../../../packages/plugins/plugin-calls/src/containers/CallArticle/CallArticle.tsx) | own | Waveform (components) | widget |
| [plugin-calls/CallArticle/Lobby](../../../../packages/plugins/plugin-calls/src/containers/CallArticle/CallArticle.tsx) | own |  | widget |
| [plugin-calls/CallDebugPanel/StatCard](../../../../packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx) | devtools |  | dashboard |
| [plugin-calls/CallDebugPanel/JsonView](../../../../packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx) | devtools |  | dashboard |
| [plugin-calls/CallSidebar/Call](../../../../packages/plugins/plugin-calls/src/containers/CallSidebar/CallSidebar.tsx) | own | Waveform (components) | widget |

## plugin-canvas

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-canvas/CanvasArticle/Canvas2DHost](../../../../packages/plugins/plugin-canvas/src/containers/CanvasArticle/CanvasArticle.tsx) | react-ui-canvas-editor |  | widget |
| [plugin-canvas/CanvasArticle/SceneEditor](../../../../packages/plugins/plugin-canvas/src/containers/CanvasArticle/CanvasArticle.tsx) | react-ui-canvas-editor |  | widget |
| [plugin-canvas/CanvasArticle/ViewNodeView](../../../../packages/plugins/plugin-canvas/src/containers/CanvasArticle/CanvasArticle.tsx) | react-ui-canvas |  | widget |
| [plugin-canvas/CanvasArticle/Card](../../../../packages/plugins/plugin-canvas/src/containers/CanvasArticle/CanvasArticle.tsx) | react-ui |  | widget |
| [plugin-canvas/CanvasArticle/Surface](../../../../packages/plugins/plugin-canvas/src/containers/CanvasArticle/CanvasArticle.tsx) | app-framework |  | widget |
| [plugin-canvas/CanvasArticle/SceneRadialMenu](../../../../packages/plugins/plugin-canvas/src/containers/CanvasArticle/CanvasArticle.tsx) | react-ui-canvas-editor |  | widget |
| [plugin-canvas/CanvasCard/Card](../../../../packages/plugins/plugin-canvas/src/containers/CanvasCard/CanvasCard.tsx) | react-ui |  | card |
| [plugin-canvas/CanvasCard/Scene3DView](../../../../packages/plugins/plugin-canvas/src/containers/CanvasCard/CanvasCard.tsx) | react-ui-canvas |  | card |
| [plugin-canvas/CanvasCard/Scene2DView](../../../../packages/plugins/plugin-canvas/src/containers/CanvasCard/CanvasCard.tsx) | react-ui-canvas |  | card |
| [plugin-canvas/CanvasDsl/SourceEditor](../../../../packages/plugins/plugin-canvas/src/containers/CanvasDsl/CanvasDsl.tsx) | own | Editor (editor) | widget |
| [plugin-canvas/CanvasProperties/Form](../../../../packages/plugins/plugin-canvas/src/containers/CanvasProperties/CanvasProperties.tsx) | react-ui-form |  | form |
| [plugin-canvas/CanvasProperties/OrderedList](../../../../packages/plugins/plugin-canvas/src/containers/CanvasProperties/CanvasProperties.tsx) | react-ui-list |  | form |
| [plugin-canvas/CanvasStage/Scene2DView](../../../../packages/plugins/plugin-canvas/src/containers/CanvasStage/CanvasStage.tsx) | react-ui-canvas |  | widget |
| [plugin-canvas/CanvasStage/Scene3DView](../../../../packages/plugins/plugin-canvas/src/containers/CanvasStage/CanvasStage.tsx) | react-ui-canvas |  | widget |
| [plugin-canvas/MeetingWhiteboard/CanvasArticle](../../../../packages/plugins/plugin-canvas/src/containers/MeetingWhiteboard/MeetingWhiteboard.tsx) | own | Canvas2DHost (canvas-editor), SceneEditor (canvas-editor), ViewNodeView (canvas), Card, Surface, SceneRadialMenu (canvas-editor) | widget |
| [plugin-canvas/MeetingWhiteboard/Surface](../../../../packages/plugins/plugin-canvas/src/containers/MeetingWhiteboard/MeetingWhiteboard.tsx) | app-framework |  | widget |

## plugin-chess

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-chess/ChessArticle/Chessboard](../../../../packages/plugins/plugin-chess/src/containers/ChessArticle/ChessArticle.tsx) | own | Gameboard (gameboard), Chessboard (gameboard) | widget |
| [plugin-chess/ChessCard/Chessboard](../../../../packages/plugins/plugin-chess/src/containers/ChessCard/ChessCard.tsx) | own | Gameboard (gameboard), Chessboard (gameboard) | card |
| [plugin-chess/ChessCard/Card](../../../../packages/plugins/plugin-chess/src/containers/ChessCard/ChessCard.tsx) | react-ui |  | card |

## plugin-chess-com

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-chess-com/ChessGameArticle/Masonry](../../../../packages/plugins/plugin-chess-com/src/containers/ChessGameArticle/ChessGameArticle.tsx) | react-ui-masonry |  | gallery |
| [plugin-chess-com/ChessGameArticle/Card](../../../../packages/plugins/plugin-chess-com/src/containers/ChessGameArticle/ChessGameArticle.tsx) | react-ui |  | gallery |
| [plugin-chess-com/ChessGameArticle/Surface](../../../../packages/plugins/plugin-chess-com/src/containers/ChessGameArticle/ChessGameArticle.tsx) | app-framework |  | gallery |

## plugin-claude

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-claude/ClaudeCodeUsage/Form](../../../../packages/plugins/plugin-claude/src/containers/ClaudeCodeUsage/ClaudeCodeUsage.tsx) | react-ui-form |  | settings |

## plugin-client

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-client/AccountContainer/Form](../../../../packages/plugins/plugin-client/src/containers/AccountContainer/AccountContainer.tsx) | react-ui-form |  | settings |
| [plugin-client/CliLoginDialog/AlertDialog](../../../../packages/plugins/plugin-client/src/containers/CliLoginDialog/CliLoginDialog.tsx) | react-ui |  | dialog |
| [plugin-client/ContactPickerContainer/ContactPicker](../../../../packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx) | shell |  | form |
| [plugin-client/ContactsContainer/Form](../../../../packages/plugins/plugin-client/src/containers/ContactsContainer/ContactsContainer.tsx) | react-ui-form |  | list |
| [plugin-client/ContactsContainer/ContactList](../../../../packages/plugins/plugin-client/src/containers/ContactsContainer/ContactsContainer.tsx) | shell |  | list |
| [plugin-client/DevicesContainer/DevicesForm](../../../../packages/plugins/plugin-client/src/containers/DevicesContainer/DevicesContainer.tsx) | own | Form (form), DeviceList (shell) | settings |
| [plugin-client/DevicesContainer/Viewport](../../../../packages/plugins/plugin-client/src/containers/DevicesContainer/DevicesContainer.tsx) | shell |  | settings |
| [plugin-client/DevicesContainer/Centered](../../../../packages/plugins/plugin-client/src/containers/DevicesContainer/DevicesContainer.tsx) | shell |  | settings |
| [plugin-client/DevicesContainer/Emoji](../../../../packages/plugins/plugin-client/src/containers/DevicesContainer/DevicesContainer.tsx) | shell |  | settings |
| [plugin-client/DevicesContainer/AuthCode](../../../../packages/plugins/plugin-client/src/containers/DevicesContainer/DevicesContainer.tsx) | shell |  | settings |
| [plugin-client/InvitationsContainer/Form](../../../../packages/plugins/plugin-client/src/containers/InvitationsContainer/InvitationsContainer.tsx) | react-ui-form |  | settings |
| [plugin-client/InvitationsContainer/Listbox](../../../../packages/plugins/plugin-client/src/containers/InvitationsContainer/InvitationsContainer.tsx) | react-ui-list |  | settings |
| [plugin-client/JoinDialog/Dialog](../../../../packages/plugins/plugin-client/src/containers/JoinDialog/JoinDialog.tsx) | react-ui |  | dialog |
| [plugin-client/JoinDialog/JoinPanel](../../../../packages/plugins/plugin-client/src/containers/JoinDialog/JoinDialog.tsx) | shell |  | dialog |
| [plugin-client/ProfileContainer/Form](../../../../packages/plugins/plugin-client/src/containers/ProfileContainer/ProfileContainer.tsx) | react-ui-form |  | settings |
| [plugin-client/ProfileContainer/EmojiPickerBlock](../../../../packages/plugins/plugin-client/src/containers/ProfileContainer/ProfileContainer.tsx) | react-ui-pickers |  | settings |
| [plugin-client/ProfileContainer/HuePicker](../../../../packages/plugins/plugin-client/src/containers/ProfileContainer/ProfileContainer.tsx) | react-ui-pickers |  | settings |
| [plugin-client/RecoveryCodeDialog/AlertDialog](../../../../packages/plugins/plugin-client/src/containers/RecoveryCodeDialog/RecoveryCodeDialog.tsx) | react-ui |  | dialog |
| [plugin-client/RecoveryCredentialsContainer/Form](../../../../packages/plugins/plugin-client/src/containers/RecoveryCredentialsContainer/RecoveryCredentialsContainer.tsx) | react-ui-form |  | settings |
| [plugin-client/RecoveryCredentialsContainer/Listbox](../../../../packages/plugins/plugin-client/src/containers/RecoveryCredentialsContainer/RecoveryCredentialsContainer.tsx) | react-ui-list |  | settings |
| [plugin-client/ResetDialog/Dialog](../../../../packages/plugins/plugin-client/src/containers/ResetDialog/ResetDialog.tsx) | react-ui |  | dialog |
| [plugin-client/ResetDialog/ConfirmReset](../../../../packages/plugins/plugin-client/src/containers/ResetDialog/ResetDialog.tsx) | shell |  | dialog |
| [plugin-client/SpaceInvitationContainer/SpaceInvitationCard](../../../../packages/plugins/plugin-client/src/containers/SpaceInvitationContainer/SpaceInvitationContainer.tsx) | shell |  | card |
| [plugin-client/UsageContainer/Form](../../../../packages/plugins/plugin-client/src/containers/UsageContainer/UsageContainer.tsx) | react-ui-form |  | settings |

## plugin-cloudflare-os

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-cloudflare-os/WorkspaceArticle/GadgetFrame](../../../../packages/plugins/plugin-cloudflare-os/src/containers/WorkspaceArticle/WorkspaceArticle.tsx) | own |  | widget |

## plugin-code

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-code/CodeArticle/CodeToolbar](../../../../packages/plugins/plugin-code/src/containers/CodeArticle/CodeArticle.tsx) | own |  | master-detail |
| [plugin-code/CodeArticle/FileTree](../../../../packages/plugins/plugin-code/src/containers/CodeArticle/CodeArticle.tsx) | own |  | master-detail |
| [plugin-code/CodeArticle/BuildOutput](../../../../packages/plugins/plugin-code/src/containers/CodeArticle/CodeArticle.tsx) | own |  | master-detail |
| [plugin-code/CodeArticle/Editor](../../../../packages/plugins/plugin-code/src/containers/CodeArticle/CodeArticle.tsx) | react-ui-editor |  | master-detail |
| [plugin-code/CodeSettings/Form](../../../../packages/plugins/plugin-code/src/containers/CodeSettings/CodeSettings.tsx) | react-ui-form |  | settings |
| [plugin-code/FeatureCompanion/FeatureCard](../../../../packages/plugins/plugin-code/src/containers/FeatureCompanion/FeatureCompanion.tsx) | own | Card | tabs |
| [plugin-code/FeatureSpecView/-](../../../../packages/plugins/plugin-code/src/containers/FeatureSpecView/FeatureSpecView.tsx) |  |  | widget |
| [plugin-code/SpecArticle/CodeView](../../../../packages/plugins/plugin-code/src/containers/SpecArticle/SpecArticle.tsx) | own | Editor (editor) | master-detail |
| [plugin-code/SpecArticle/DataModelGraph](../../../../packages/plugins/plugin-code/src/containers/SpecArticle/SpecArticle.tsx) | own | Card, Graph2DView (canvas-editor) | master-detail |
| [plugin-code/SpecArticle/ApiSurface](../../../../packages/plugins/plugin-code/src/containers/SpecArticle/SpecArticle.tsx) | own |  | master-detail |
| [plugin-code/SpecArticle/Editor](../../../../packages/plugins/plugin-code/src/containers/SpecArticle/SpecArticle.tsx) | react-ui-editor |  | master-detail |
| [plugin-code/SpecArticle/Splitter](../../../../packages/plugins/plugin-code/src/containers/SpecArticle/SpecArticle.tsx) | react-ui |  | master-detail |
| [plugin-code/SpecArticle/SpecViews](../../../../packages/plugins/plugin-code/src/containers/SpecArticle/SpecArticle.tsx) | plugin-projects |  | master-detail |
| [plugin-code/SpecFeatures/FeatureKanban](../../../../packages/plugins/plugin-code/src/containers/SpecFeatures/SpecFeatures.tsx) | own | Mosaic (mosaic), Board (mosaic), Card | board |

## plugin-code-graph

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-code-graph/CodeGraphArticle/CodeGraphDiagram](../../../../packages/plugins/plugin-code-graph/src/containers/CodeGraphArticle/CodeGraphArticle.tsx) | own | SceneSvg (plugin-illustrator) | widget |
| [plugin-code-graph/CodeGraphArticle/CodeGraphCanvas](../../../../packages/plugins/plugin-code-graph/src/containers/CodeGraphArticle/CodeGraphArticle.tsx) | own | Graph2DView (canvas-editor) | widget |
| [plugin-code-graph/CodeGraphArticle/NodeDetails](../../../../packages/plugins/plugin-code-graph/src/containers/CodeGraphArticle/CodeGraphArticle.tsx) | own | Card, SyntaxHighlighter (syntax-highlighter) | widget |
| [plugin-code-graph/CodeGraphArticle/CommandBar](../../../../packages/plugins/plugin-code-graph/src/containers/CodeGraphArticle/CodeGraphArticle.tsx) | own | Card | widget |

## plugin-commerce

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-commerce/ProviderArticle/-](../../../../packages/plugins/plugin-commerce/src/containers/ProviderArticle/ProviderArticle.tsx) |  |  | detail |
| [plugin-commerce/ResultCard/Card](../../../../packages/plugins/plugin-commerce/src/containers/ResultCard/ResultCard.tsx) | react-ui |  | card |
| [plugin-commerce/SearchArticle/ResultCard](../../../../packages/plugins/plugin-commerce/src/containers/SearchArticle/SearchArticle.tsx) | own | Card | gallery |
| [plugin-commerce/SearchArticle/Carousel](../../../../packages/plugins/plugin-commerce/src/containers/SearchArticle/SearchArticle.tsx) | react-ui |  | gallery |
| [plugin-commerce/SearchArticle/Masonry](../../../../packages/plugins/plugin-commerce/src/containers/SearchArticle/SearchArticle.tsx) | react-ui-masonry |  | gallery |
| [plugin-commerce/SearchProperties/Form](../../../../packages/plugins/plugin-commerce/src/containers/SearchProperties/SearchProperties.tsx) | react-ui-form |  | form |

## plugin-conductor

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-conductor/CanvasArticle/ComputeBoard](../../../../packages/plugins/plugin-conductor/src/containers/CanvasArticle/CanvasArticle.tsx) | react-ui-canvas-compute |  | widget |

## plugin-connector

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-connector/ConnectionArticle/ConnectionView](../../../../packages/plugins/plugin-connector/src/containers/ConnectionArticle/ConnectionArticle.tsx) | own | Form (form), JsonHighlighter (syntax-highlighter) | detail |
| [plugin-connector/ConnectionArticle/Surface](../../../../packages/plugins/plugin-connector/src/containers/ConnectionArticle/ConnectionArticle.tsx) | app-framework |  | detail |
| [plugin-connector/ConnectionSettingsArticle/Form](../../../../packages/plugins/plugin-connector/src/containers/ConnectionSettingsArticle/ConnectionSettingsArticle.tsx) | react-ui-form |  | list |
| [plugin-connector/ConnectionSettingsArticle/Listbox](../../../../packages/plugins/plugin-connector/src/containers/ConnectionSettingsArticle/ConnectionSettingsArticle.tsx) | react-ui-list |  | list |
| [plugin-connector/ConnectorCompanion/Form](../../../../packages/plugins/plugin-connector/src/containers/ConnectorCompanion/ConnectorCompanion.tsx) | react-ui-form |  | form |
| [plugin-connector/CustomTokenDialog/Dialog](../../../../packages/plugins/plugin-connector/src/containers/CustomTokenDialog/CustomTokenDialog.tsx) | react-ui |  | dialog |
| [plugin-connector/CustomTokenDialog/Form](../../../../packages/plugins/plugin-connector/src/containers/CustomTokenDialog/CustomTokenDialog.tsx) | react-ui-form |  | dialog |
| [plugin-connector/SyncTargetsDialog/Dialog](../../../../packages/plugins/plugin-connector/src/containers/SyncTargetsDialog/SyncTargetsDialog.tsx) | react-ui |  | dialog |
| [plugin-connector/SyncTargetsDialog/Listbox](../../../../packages/plugins/plugin-connector/src/containers/SyncTargetsDialog/SyncTargetsDialog.tsx) | react-ui |  | dialog |

## plugin-crx

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-crx/CrxSettings/Form](../../../../packages/plugins/plugin-crx/src/containers/CrxSettings/CrxSettings.tsx) | react-ui-form |  | settings |

## plugin-debug

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-debug/DebugConsole/Terminal](../../../../packages/plugins/plugin-debug/src/containers/DebugConsole/DebugConsole.tsx) | react-ui-terminal |  | widget |
| [plugin-debug/DebugObjectPanel/ObjectsTree](../../../../packages/plugins/plugin-debug/src/containers/DebugObjectPanel/DebugObjectPanel.tsx) | devtools |  | master-detail |
| [plugin-debug/DebugObjectPanel/Syntax](../../../../packages/plugins/plugin-debug/src/containers/DebugObjectPanel/DebugObjectPanel.tsx) | react-ui-syntax-highlighter |  | master-detail |
| [plugin-debug/DebugObjectPanel/Surface](../../../../packages/plugins/plugin-debug/src/containers/DebugObjectPanel/DebugObjectPanel.tsx) | app-framework |  | master-detail |
| [plugin-debug/DebugPanel/Splitter](../../../../packages/plugins/plugin-debug/src/containers/DebugPanel/DebugPanel.tsx) | react-ui |  | master-detail |
| [plugin-debug/DebugPanel/Surface](../../../../packages/plugins/plugin-debug/src/containers/DebugPanel/DebugPanel.tsx) | app-framework |  | master-detail |
| [plugin-debug/DebugPanel/Tree](../../../../packages/plugins/plugin-debug/src/containers/DebugPanel/DebugPanel.tsx) | react-ui-list |  | master-detail |
| [plugin-debug/DebugPanelDrawer/DebugPanel](../../../../packages/plugins/plugin-debug/src/containers/DebugPanelDrawer/DebugPanelDrawer.tsx) | own | Splitter, Surface, Tree (list) | master-detail |
| [plugin-debug/DebugPanelDrawer/DebugPanelHeader](../../../../packages/plugins/plugin-debug/src/containers/DebugPanelDrawer/DebugPanelDrawer.tsx) | own |  | master-detail |
| [plugin-debug/DebugPanelStatus/DebugPanel](../../../../packages/plugins/plugin-debug/src/containers/DebugPanelStatus/DebugPanelStatus.tsx) | own | Splitter, Surface, Tree (list) | chrome |
| [plugin-debug/DebugPanelStatus/DebugPanelHeader](../../../../packages/plugins/plugin-debug/src/containers/DebugPanelStatus/DebugPanelStatus.tsx) | own |  | chrome |
| [plugin-debug/DebugPanelStatus/StatusBar](../../../../packages/plugins/plugin-debug/src/containers/DebugPanelStatus/DebugPanelStatus.tsx) | plugin-status-bar |  | chrome |
| [plugin-debug/DebugPortSettings/Form](../../../../packages/plugins/plugin-debug/src/containers/DebugPortSettings/DebugPortSettings.tsx) | react-ui-form |  | settings |
| [plugin-debug/DebugPortSettings/Logger](../../../../packages/plugins/plugin-debug/src/containers/DebugPortSettings/DebugPortSettings.tsx) | react-ui-debug |  | settings |
| [plugin-debug/DebugSettings/DebugPortSettings](../../../../packages/plugins/plugin-debug/src/containers/DebugSettings/DebugSettings.tsx) | own | Form (form), Logger (debug) | settings |
| [plugin-debug/DebugSettings/Form](../../../../packages/plugins/plugin-debug/src/containers/DebugSettings/DebugSettings.tsx) | react-ui-form |  | settings |
| [plugin-debug/DebugSpaceObjectsPanel/ObjectsTree](../../../../packages/plugins/plugin-debug/src/containers/DebugSpaceObjectsPanel/DebugSpaceObjectsPanel.tsx) | devtools |  | list |
| [plugin-debug/DebugSpaceObjectsPanel/JsonHighlighter](../../../../packages/plugins/plugin-debug/src/containers/DebugSpaceObjectsPanel/DebugSpaceObjectsPanel.tsx) | react-ui-syntax-highlighter |  | list |
| [plugin-debug/DebugStatus/StatusBar](../../../../packages/plugins/plugin-debug/src/containers/DebugStatus/DebugStatus.tsx) | plugin-status-bar |  | chrome |
| [plugin-debug/LoggerPanel/Logger](../../../../packages/plugins/plugin-debug/src/containers/LoggerPanel/LoggerPanel.tsx) | react-ui-debug |  | list |
| [plugin-debug/ObjectPanels/-](../../../../packages/plugins/plugin-debug/src/containers/ObjectPanels/AccessTokenPanel.tsx) |  |  | list |
| [plugin-debug/SpaceGenerator/SchemaTable](../../../../packages/plugins/plugin-debug/src/containers/SpaceGenerator/SpaceGenerator.tsx) | own |  | form |
| [plugin-debug/SpaceGenerator/ProgressMeter](../../../../packages/plugins/plugin-debug/src/containers/SpaceGenerator/SpaceGenerator.tsx) | react-ui-components |  | form |
| [plugin-debug/StatsPanel/StatCard](../../../../packages/plugins/plugin-debug/src/containers/StatsPanel/StatsPanel.tsx) | devtools |  | dashboard |
| [plugin-debug/Wireframe/JsonHighlighter](../../../../packages/plugins/plugin-debug/src/containers/Wireframe/Wireframe.tsx) | react-ui-syntax-highlighter |  | widget |

## plugin-deck

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-deck/Deck/Companion](../../../../packages/plugins/plugin-deck/src/containers/Deck/Deck.tsx) | own | Surface | chrome |
| [plugin-deck/Deck/Sidebar](../../../../packages/plugins/plugin-deck/src/containers/Deck/Deck.tsx) | own | Tabs, Surface | chrome |
| [plugin-deck/Deck/ComplementarySidebar](../../../../packages/plugins/plugin-deck/src/containers/Deck/Deck.tsx) | own | Tabs, Surface | chrome |
| [plugin-deck/Deck/Plank](../../../../packages/plugins/plugin-deck/src/containers/Deck/Deck.tsx) | own | Surface | chrome |
| [plugin-deck/Deck/FoldSpine](../../../../packages/plugins/plugin-deck/src/containers/Deck/Deck.tsx) | own |  | chrome |
| [plugin-deck/Deck/Surface](../../../../packages/plugins/plugin-deck/src/containers/Deck/Deck.tsx) | app-framework |  | chrome |
| [plugin-deck/Deck/Splitter](../../../../packages/plugins/plugin-deck/src/containers/Deck/Deck.tsx) | react-ui |  | chrome |
| [plugin-deck/Deck/Mosaic](../../../../packages/plugins/plugin-deck/src/containers/Deck/Deck.tsx) | react-ui-mosaic |  | chrome |
| [plugin-deck/DeckLayout/Deck](../../../../packages/plugins/plugin-deck/src/containers/DeckLayout/DeckLayout.tsx) | own | Surface, Splitter, Mosaic (mosaic), Tabs | chrome |
| [plugin-deck/DeckLayout/Dialog](../../../../packages/plugins/plugin-deck/src/containers/DeckLayout/DeckLayout.tsx) | own | Surface, Dialog | chrome |
| [plugin-deck/DeckLayout/Surface](../../../../packages/plugins/plugin-deck/src/containers/DeckLayout/DeckLayout.tsx) | app-framework |  | chrome |
| [plugin-deck/DeckSettings/Form](../../../../packages/plugins/plugin-deck/src/containers/DeckSettings/DeckSettings.tsx) | react-ui-form |  | settings |
| [plugin-deck/DetailCompanion/Surface](../../../../packages/plugins/plugin-deck/src/containers/DetailCompanion/DetailCompanion.tsx) | app-framework |  | delegate |
| [plugin-deck/Overlays/Surface](../../../../packages/plugins/plugin-deck/src/containers/Overlays/Dialog.tsx) | app-framework |  | chrome |
| [plugin-deck/Overlays/Dialog](../../../../packages/plugins/plugin-deck/src/containers/Overlays/Dialog.tsx) | react-ui |  | chrome |
| [plugin-deck/Overlays/Card](../../../../packages/plugins/plugin-deck/src/containers/Overlays/Dialog.tsx) | react-ui |  | chrome |
| [plugin-deck/Overlays/Popover](../../../../packages/plugins/plugin-deck/src/containers/Overlays/Dialog.tsx) | react-ui |  | chrome |
| [plugin-deck/Sidebar/PlankLoading](../../../../packages/plugins/plugin-deck/src/containers/Sidebar/Sidebar.tsx) | own |  | chrome |
| [plugin-deck/Sidebar/Tabs](../../../../packages/plugins/plugin-deck/src/containers/Sidebar/Sidebar.tsx) | react-ui |  | chrome |
| [plugin-deck/Sidebar/Surface](../../../../packages/plugins/plugin-deck/src/containers/Sidebar/Sidebar.tsx) | app-framework |  | chrome |

## plugin-devtools

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-devtools/CliArticle/Terminal](../../../../packages/plugins/plugin-devtools/src/containers/CliArticle/CliArticle.tsx) | react-ui-terminal |  | widget |
| [plugin-devtools/CliArticle/Placeholder](../../../../packages/plugins/plugin-devtools/src/containers/CliArticle/CliArticle.tsx) | devtools |  | widget |
| [plugin-devtools/DebugGraph/Tree](../../../../packages/plugins/plugin-devtools/src/containers/DebugGraph/DebugGraph.tsx) | devtools |  | list |
| [plugin-devtools/DevtoolsOverviewContainer/StatsPanel](../../../../packages/plugins/plugin-devtools/src/containers/DevtoolsOverviewContainer/DevtoolsOverviewContainer.tsx) | devtools |  | dashboard |
| [plugin-devtools/DevtoolsOverviewContainer/Surface](../../../../packages/plugins/plugin-devtools/src/containers/DevtoolsOverviewContainer/DevtoolsOverviewContainer.tsx) | app-framework |  | dashboard |
| [plugin-devtools/GithubPanel/-](../../../../packages/plugins/plugin-devtools/src/containers/GithubPanel/GithubPanel.tsx) |  |  | master-detail |
| [plugin-devtools/RegistryArticle/Searchbar](../../../../packages/plugins/plugin-devtools/src/containers/RegistryArticle/RegistryArticle.tsx) | devtools |  | master-detail |
| [plugin-devtools/RegistryArticle/DynamicTable](../../../../packages/plugins/plugin-devtools/src/containers/RegistryArticle/RegistryArticle.tsx) | react-ui-table |  | master-detail |
| [plugin-devtools/RegistryArticle/JsonView](../../../../packages/plugins/plugin-devtools/src/containers/RegistryArticle/RegistryArticle.tsx) | devtools |  | master-detail |
| [plugin-devtools/RegistryArticle/Placeholder](../../../../packages/plugins/plugin-devtools/src/containers/RegistryArticle/RegistryArticle.tsx) | devtools |  | master-detail |
| [plugin-devtools/ServicesArticle/ServiceHypercube](../../../../packages/plugins/plugin-devtools/src/containers/ServicesArticle/ServicesArticle.tsx) | own | Hypercube (explorer) | widget |
| [plugin-devtools/ServicesArticle/ServiceGraphView](../../../../packages/plugins/plugin-devtools/src/containers/ServicesArticle/ServicesArticle.tsx) | own | ServiceCard (trace) | widget |
| [plugin-devtools/ServicesPanel/ServiceGraphView](../../../../packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx) | own | ServiceCard (trace) | list |
| [plugin-devtools/ServicesPanel/ServiceList](../../../../packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx) | react-ui-trace |  | list |
| [plugin-devtools/ToolsExplorerContainer/ToolsExplorer](../../../../packages/plugins/plugin-devtools/src/containers/ToolsExplorerContainer/ToolsExplorerContainer.tsx) | react-ui-introspect |  | widget |

## plugin-discord

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-discord/DiscordAgentSetup/DiscordSetup](../../../../packages/plugins/plugin-discord/src/containers/DiscordAgentSetup/DiscordAgentSetup.tsx) | own | Form (form), Listbox (list) | form |
| [plugin-discord/DiscordChannelProperties/DiscordBotToolbar](../../../../packages/plugins/plugin-discord/src/containers/DiscordChannelProperties/DiscordChannelProperties.tsx) | own |  | form |
| [plugin-discord/DiscordChannelProperties/DiscordChannelForm](../../../../packages/plugins/plugin-discord/src/containers/DiscordChannelProperties/DiscordChannelProperties.tsx) | own | Form (form) | form |
| [plugin-discord/DiscordChannelProperties/DiscordBotStatus](../../../../packages/plugins/plugin-discord/src/containers/DiscordChannelProperties/DiscordChannelProperties.tsx) | own |  | form |
| [plugin-discord/DiscordConnectionSetup/DiscordSetup](../../../../packages/plugins/plugin-discord/src/containers/DiscordConnectionSetup/DiscordConnectionSetup.tsx) | own | Form (form), Listbox (list) | form |
| [plugin-discord/DiscordConnectionSetup/Form](../../../../packages/plugins/plugin-discord/src/containers/DiscordConnectionSetup/DiscordConnectionSetup.tsx) | react-ui-form |  | form |

## plugin-doctor

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-doctor/DiagnosticsPanel/-](../../../../packages/plugins/plugin-doctor/src/containers/DiagnosticsPanel/DiagnosticsPanel.tsx) |  |  | list |

## plugin-ethereum

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-ethereum/AddAccountDialog/Dialog](../../../../packages/plugins/plugin-ethereum/src/containers/AddAccountDialog/AddAccountDialog.tsx) | react-ui |  | dialog |
| [plugin-ethereum/AddAccountDialog/Form](../../../../packages/plugins/plugin-ethereum/src/containers/AddAccountDialog/AddAccountDialog.tsx) | react-ui-form |  | dialog |

## plugin-excalidraw

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-excalidraw/ExcalidrawArticle/Excalidraw](../../../../packages/plugins/plugin-excalidraw/src/containers/ExcalidrawArticle/ExcalidrawArticle.tsx) | @excalidraw/excalidraw |  | widget |
| [plugin-excalidraw/ExcalidrawArticle/MainMenu](../../../../packages/plugins/plugin-excalidraw/src/containers/ExcalidrawArticle/ExcalidrawArticle.tsx) | @excalidraw/excalidraw |  | widget |
| [plugin-excalidraw/ExcalidrawSettings/Form](../../../../packages/plugins/plugin-excalidraw/src/containers/ExcalidrawSettings/ExcalidrawSettings.tsx) | react-ui-form |  | settings |

## plugin-explorer

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-explorer/ExplorerArticle/GraphQuery](../../../../packages/plugins/plugin-explorer/src/containers/ExplorerArticle/ExplorerArticle.tsx) | own | Popover, QueryEditor (query), Listbox (list) | widget |
| [plugin-explorer/ExplorerArticle/HypercubeView](../../../../packages/plugins/plugin-explorer/src/containers/ExplorerArticle/ExplorerArticle.tsx) | own | Hypercube (explorer) | widget |
| [plugin-explorer/ExplorerArticle/Visualization](../../../../packages/plugins/plugin-explorer/src/containers/ExplorerArticle/ExplorerArticle.tsx) | own | SVG (graph) | widget |
| [plugin-explorer/NeighborhoodCompanion/Visualization](../../../../packages/plugins/plugin-explorer/src/containers/NeighborhoodCompanion/NeighborhoodCompanion.tsx) | own | SVG (graph) | widget |

## plugin-file

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-file/FileArticle/Preview](../../../../packages/plugins/plugin-file/src/containers/FileArticle/FileArticle.tsx) | own |  | widget |
| [plugin-file/FileCard/Card](../../../../packages/plugins/plugin-file/src/containers/FileCard/FileCard.tsx) | react-ui |  | card |
| [plugin-file/FileProperties/Form](../../../../packages/plugins/plugin-file/src/containers/FileProperties/FileProperties.tsx) | react-ui-form |  | form |
| [plugin-file/FileSettings/Form](../../../../packages/plugins/plugin-file/src/containers/FileSettings/FileSettings.tsx) | react-ui-form |  | settings |

## plugin-file-system

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-file-system/WorkspaceSettingsContainer/Form](../../../../packages/plugins/plugin-file-system/src/containers/WorkspaceSettingsContainer.tsx) | react-ui-form |  | settings |
| [plugin-file-system/WorkspaceSettingsContainer/IconPicker](../../../../packages/plugins/plugin-file-system/src/containers/WorkspaceSettingsContainer.tsx) | react-ui-pickers |  | settings |
| [plugin-file-system/WorkspaceSettingsContainer/HuePicker](../../../../packages/plugins/plugin-file-system/src/containers/WorkspaceSettingsContainer.tsx) | react-ui-pickers |  | settings |

## plugin-finance

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-finance/InstrumentArticle/InstrumentPosition](../../../../packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx) | own | Dashboard (dashboard), Plot (plot), DynamicTable (table) | dashboard |
| [plugin-finance/InstrumentArticle/CompanyDashboard](../../../../packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx) | own | Dashboard (dashboard), Plot (plot), DynamicTable (table) | dashboard |
| [plugin-finance/InstrumentArticle/TradingViewChart](../../../../packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx) | own |  | dashboard |
| [plugin-finance/InstrumentArticle/Card](../../../../packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx) | react-ui |  | dashboard |
| [plugin-finance/InstrumentCard/TradingViewChart](../../../../packages/plugins/plugin-finance/src/containers/InstrumentCard/InstrumentCard.tsx) | own |  | card |
| [plugin-finance/InstrumentCard/Card](../../../../packages/plugins/plugin-finance/src/containers/InstrumentCard/InstrumentCard.tsx) | react-ui |  | card |
| [plugin-finance/PortfolioArticle/PortfolioDashboard](../../../../packages/plugins/plugin-finance/src/containers/PortfolioArticle/PortfolioArticle.tsx) | own | Popover, Listbox, Dashboard (dashboard), DynamicTable (table), Plot (plot), Board (board), Card | dashboard |

## plugin-game

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-game/GameArticle/-](../../../../packages/plugins/plugin-game/src/containers/GameArticle/GameArticle.tsx) |  |  | delegate |
| [plugin-game/GameCard/-](../../../../packages/plugins/plugin-game/src/containers/GameCard/GameCard.tsx) |  |  | card |

## plugin-github

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-github/ImportPullRequestDialog/Dialog](../../../../packages/plugins/plugin-github/src/containers/ImportPullRequestDialog/ImportPullRequestDialog.tsx) | react-ui |  | dialog |
| [plugin-github/ImportPullRequestDialog/Form](../../../../packages/plugins/plugin-github/src/containers/ImportPullRequestDialog/ImportPullRequestDialog.tsx) | react-ui-form |  | dialog |
| [plugin-github/PullRequestArticle/PullRequestStatus](../../../../packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx) | own |  | tabs |
| [plugin-github/PullRequestArticle/PullRequestOverview](../../../../packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx) | own | Popover, Listbox (list), Form (form), MarkdownView (markdown), MarkdownLink (markdown), DxAnchor (lit-ui), Masonry (masonry), Card | tabs |
| [plugin-github/PullRequestArticle/WalkthroughView](../../../../packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx) | own | TextEditor (editor) | tabs |
| [plugin-github/PullRequestArticle/PullRequestFiles](../../../../packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx) | own | Tree (list), TextEditor (editor) | tabs |
| [plugin-github/PullRequestArticle/Tabs](../../../../packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx) | react-ui |  | tabs |
| [plugin-github/PullRequestArticle/ProgressMeter](../../../../packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx) | react-ui-components |  | tabs |
| [plugin-github/PullRequestCardMenu/-](../../../../packages/plugins/plugin-github/src/containers/PullRequestCardMenu/PullRequestCardMenu.tsx) |  |  | chrome |
| [plugin-github/PullRequestsArticle/QueryEditor](../../../../packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx) | react-ui-query |  | list |
| [plugin-github/PullRequestsArticle/Listbox](../../../../packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx) | react-ui-list |  | list |
| [plugin-github/WalkthroughArticle/PullRequestArticle](../../../../packages/plugins/plugin-github/src/containers/WalkthroughArticle/WalkthroughArticle.tsx) | own | Tabs, ProgressMeter (components), Popover, Listbox (list), Form (form), MarkdownView (markdown), MarkdownLink (markdown), DxAnchor (lit-ui), Masonry (masonry), Card, TextEditor (editor), Tree (list) | tabs |

## plugin-handpan

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-handpan/InstrumentArticle/Tuner](../../../../packages/plugins/plugin-handpan/src/containers/InstrumentArticle/InstrumentArticle.tsx) | own | Oscilloscope (audio) | widget |

## plugin-ibkr

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-ibkr/PortfolioProperties/Form](../../../../packages/plugins/plugin-ibkr/src/containers/PortfolioProperties/PortfolioProperties.tsx) | react-ui-form |  | form |
| [plugin-ibkr/PortfolioReports/ReportSections](../../../../packages/plugins/plugin-ibkr/src/containers/PortfolioReports/PortfolioReports.tsx) | own | DynamicTable (table) | dashboard |

## plugin-illustrator

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-illustrator/DrawingArticle/VariantSurface](../../../../packages/plugins/plugin-illustrator/src/containers/DrawingArticle/DrawingArticle.tsx) | own |  | widget |
| [plugin-illustrator/DrawingCard/VariantSurface](../../../../packages/plugins/plugin-illustrator/src/containers/DrawingCard/DrawingCard.tsx) | own |  | card |
| [plugin-illustrator/DrawingScores/-](../../../../packages/plugins/plugin-illustrator/src/containers/DrawingScores/DrawingScores.tsx) |  |  | list |
| [plugin-illustrator/SvgArticle/SceneSvg](../../../../packages/plugins/plugin-illustrator/src/containers/SvgArticle/SvgArticle.tsx) | own |  | widget |

## plugin-inbox

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-inbox/AttachmentArticle/-](../../../../packages/plugins/plugin-inbox/src/containers/AttachmentArticle/AttachmentArticle.tsx) |  |  | widget |
| [plugin-inbox/CalendarArticle/EventStack](../../../../packages/plugins/plugin-inbox/src/containers/CalendarArticle/CalendarArticle.tsx) | own | Mosaic (mosaic), CardTile (card), Card, Row (card), RefEditor (form) | master-detail |
| [plugin-inbox/CalendarArticle/Calendar](../../../../packages/plugins/plugin-inbox/src/containers/CalendarArticle/CalendarArticle.tsx) | react-ui-calendar |  | master-detail |
| [plugin-inbox/CalendarProperties/Form](../../../../packages/plugins/plugin-inbox/src/containers/CalendarProperties/CalendarProperties.tsx) | react-ui-form |  | form |
| [plugin-inbox/EditMessageArticle/EditMessage](../../../../packages/plugins/plugin-inbox/src/containers/EditMessageArticle/EditMessageArticle.tsx) | own | RefEditor (form), Editor (editor) | form |
| [plugin-inbox/EventArticle/Event](../../../../packages/plugins/plugin-inbox/src/containers/EventArticle/EventArticle.tsx) | own | Card, Row (card), RefEditor (form), Editor (editor) | detail |
| [plugin-inbox/EventArticle/ObjectArticle](../../../../packages/plugins/plugin-inbox/src/containers/EventArticle/EventArticle.tsx) | own |  | detail |
| [plugin-inbox/EventCard/EventDetails](../../../../packages/plugins/plugin-inbox/src/containers/EventCard/EventCard.tsx) | own | Card, Row (card), RefEditor (form) | card |
| [plugin-inbox/EventCard/Card](../../../../packages/plugins/plugin-inbox/src/containers/EventCard/EventCard.tsx) | react-ui |  | card |
| [plugin-inbox/MailboxArticle/TopicBoard](../../../../packages/plugins/plugin-inbox/src/containers/MailboxArticle/MailboxArticle.tsx) | own | CardTile (card), Card, Board (mosaic), Editor (editor) | list |
| [plugin-inbox/MailboxArticle/InboxStack](../../../../packages/plugins/plugin-inbox/src/containers/MailboxArticle/MailboxArticle.tsx) | own | Mosaic (mosaic), CardTile (card), Card, Row (card), Highlighted (search), ContactAvatar (card) | list |
| [plugin-inbox/MailboxArticle/ProgressMeter](../../../../packages/plugins/plugin-inbox/src/containers/MailboxArticle/MailboxArticle.tsx) | react-ui-components |  | list |
| [plugin-inbox/MailboxProperties/Form](../../../../packages/plugins/plugin-inbox/src/containers/MailboxProperties/MailboxProperties.tsx) | react-ui-form |  | form |
| [plugin-inbox/MessageArticle/ConversationStack](../../../../packages/plugins/plugin-inbox/src/containers/MessageArticle/MessageArticle.tsx) | own | Mosaic (mosaic), Card, ContactAvatar (card), Row (card), Avatar (card), Html (html), Editor (editor), RefEditor (form) | list |
| [plugin-inbox/MessageArticle/Surface](../../../../packages/plugins/plugin-inbox/src/containers/MessageArticle/MessageArticle.tsx) | app-framework |  | list |
| [plugin-inbox/MessageCard/Card](../../../../packages/plugins/plugin-inbox/src/containers/MessageCard/MessageCard.tsx) | react-ui |  | card |
| [plugin-inbox/MessageCard/Avatar](../../../../packages/plugins/plugin-inbox/src/containers/MessageCard/MessageCard.tsx) | react-ui-card |  | card |
| [plugin-inbox/MessageCard/Row](../../../../packages/plugins/plugin-inbox/src/containers/MessageCard/MessageCard.tsx) | react-ui-card |  | card |
| [plugin-inbox/RelatedToContact/RelatedMessages](../../../../packages/plugins/plugin-inbox/src/containers/RelatedToContact/RelatedToContact.tsx) | own | Card | card |
| [plugin-inbox/RelatedToContact/RelatedEvents](../../../../packages/plugins/plugin-inbox/src/containers/RelatedToContact/RelatedToContact.tsx) | own | Card | card |
| [plugin-inbox/RelatedToContact/Card](../../../../packages/plugins/plugin-inbox/src/containers/RelatedToContact/RelatedToContact.tsx) | react-ui |  | card |
| [plugin-inbox/RelatedToOrganization/RelatedContacts](../../../../packages/plugins/plugin-inbox/src/containers/RelatedToOrganization/RelatedToOrganization.tsx) | own | Card, Avatar (card) | card |
| [plugin-inbox/RelatedToOrganization/Card](../../../../packages/plugins/plugin-inbox/src/containers/RelatedToOrganization/RelatedToOrganization.tsx) | react-ui |  | card |
| [plugin-inbox/SaveFilterPopover/Popover](../../../../packages/plugins/plugin-inbox/src/containers/SaveFilterPopover/SaveFilterPopover.tsx) | react-ui |  | dialog |
| [plugin-inbox/SubscriptionsArticle/Mosaic](../../../../packages/plugins/plugin-inbox/src/containers/SubscriptionsArticle/SubscriptionsArticle.tsx) | react-ui-mosaic |  | list |
| [plugin-inbox/SubscriptionsArticle/Card](../../../../packages/plugins/plugin-inbox/src/containers/SubscriptionsArticle/SubscriptionsArticle.tsx) | react-ui |  | list |
| [plugin-inbox/SubscriptionsArticle/SearchList](../../../../packages/plugins/plugin-inbox/src/containers/SubscriptionsArticle/SubscriptionsArticle.tsx) | react-ui-search |  | list |

## plugin-kanban

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-kanban/KanbanArticle/KanbanBoard](../../../../packages/plugins/plugin-kanban/src/containers/KanbanArticle/KanbanArticle.tsx) | own | Board (mosaic), Mosaic (mosaic), Card, Surface | board |
| [plugin-kanban/KanbanCard/Card](../../../../packages/plugins/plugin-kanban/src/containers/KanbanCard/KanbanCard.tsx) | react-ui |  | card |
| [plugin-kanban/KanbanProperties/SelectField](../../../../packages/plugins/plugin-kanban/src/containers/KanbanProperties/KanbanProperties.tsx) | react-ui-form |  | form |
| [plugin-kanban/KanbanProperties/Form](../../../../packages/plugins/plugin-kanban/src/containers/KanbanProperties/KanbanProperties.tsx) | react-ui-form |  | form |

## plugin-library

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-library/BookArticle/MarkdownView](../../../../packages/plugins/plugin-library/src/containers/BookArticle/BookArticle.tsx) | react-ui-markdown |  | tabs |
| [plugin-library/BookArticle/Form](../../../../packages/plugins/plugin-library/src/containers/BookArticle/BookArticle.tsx) | react-ui-form |  | tabs |
| [plugin-library/BookCard/Card](../../../../packages/plugins/plugin-library/src/containers/BookCard/BookCard.tsx) | react-ui |  | card |
| [plugin-library/BookNotesCompanion/Surface](../../../../packages/plugins/plugin-library/src/containers/BookNotesCompanion/BookNotesCompanion.tsx) | app-framework |  | delegate |

## plugin-lighthouse

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-lighthouse/LighthouseMetaArticle/LighthouseMeta](../../../../packages/plugins/plugin-lighthouse/src/containers/LighthouseMetaArticle/LighthouseMetaArticle.tsx) | own | Card, Tabs | tabs |
| [plugin-lighthouse/ResearchArticle/ResearchThread](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | own | ChatThread (assistant), TogglePanel (components) | tabs |
| [plugin-lighthouse/ResearchArticle/SubjectGraph](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | own | Card | tabs |
| [plugin-lighthouse/ResearchArticle/TracePanel](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | own |  | tabs |
| [plugin-lighthouse/ResearchArticle/ModelPanel](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | own |  | tabs |
| [plugin-lighthouse/ResearchArticle/FiltersPanel](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | own |  | tabs |
| [plugin-lighthouse/ResearchArticle/ResultsMap](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | own | Map (geo) | tabs |
| [plugin-lighthouse/ResearchArticle/ActiveFilters](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | own |  | tabs |
| [plugin-lighthouse/ResearchArticle/ResultCard](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | own | Card, Map (geo), TileLayer (react-leaflet), AttributionControl (react-leaflet), Circle (react-leaflet), CircleMarker (react-leaflet) | tabs |
| [plugin-lighthouse/ResearchArticle/Form](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | react-ui-form |  | tabs |
| [plugin-lighthouse/ResearchArticle/Masonry](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx) | react-ui-masonry |  | tabs |
| [plugin-lighthouse/ResearchListArticle/ResearchList](../../../../packages/plugins/plugin-lighthouse/src/containers/ResearchListArticle/ResearchListArticle.tsx) | own |  | list |
| [plugin-lighthouse/ResultArticle/ResultDetail](../../../../packages/plugins/plugin-lighthouse/src/containers/ResultArticle/ResultArticle.tsx) | own | Carousel, Map (geo), TileLayer (react-leaflet), AttributionControl (react-leaflet), Circle (react-leaflet), CircleMarker (react-leaflet) | master-detail |
| [plugin-lighthouse/ResultArticle/RelationsPanel](../../../../packages/plugins/plugin-lighthouse/src/containers/ResultArticle/ResultArticle.tsx) | own | Card | master-detail |

## plugin-lingo

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-lingo/FlashcardsArticle/Flashcard](../../../../packages/plugins/plugin-lingo/src/containers/FlashcardsArticle/FlashcardsArticle.tsx) | own |  | widget |
| [plugin-lingo/ReaderArticle/ReaderPane](../../../../packages/plugins/plugin-lingo/src/containers/ReaderArticle/ReaderArticle.tsx) | own | Editor (editor) | widget |
| [plugin-lingo/VocabularyArticle/WordList](../../../../packages/plugins/plugin-lingo/src/containers/VocabularyArticle/VocabularyArticle.tsx) | own |  | list |

## plugin-magazine

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-magazine/FeedArticle/PostStack](../../../../packages/plugins/plugin-magazine/src/containers/FeedArticle/FeedArticle.tsx) | own | Mosaic (mosaic), Card | list |
| [plugin-magazine/FeedArticle/ProgressMeter](../../../../packages/plugins/plugin-magazine/src/containers/FeedArticle/FeedArticle.tsx) | react-ui-components |  | list |
| [plugin-magazine/FeedProperties/Form](../../../../packages/plugins/plugin-magazine/src/containers/FeedProperties/FeedProperties.tsx) | react-ui-form |  | form |
| [plugin-magazine/MagazineArticle/Masonry](../../../../packages/plugins/plugin-magazine/src/containers/MagazineArticle/MagazineArticle.tsx) | react-ui-masonry |  | gallery |
| [plugin-magazine/MagazineArticle/ProgressMeter](../../../../packages/plugins/plugin-magazine/src/containers/MagazineArticle/MagazineArticle.tsx) | react-ui-components |  | gallery |
| [plugin-magazine/MagazineArticle/Card](../../../../packages/plugins/plugin-magazine/src/containers/MagazineArticle/MagazineArticle.tsx) | react-ui |  | gallery |
| [plugin-magazine/PostArticle/PostContent](../../../../packages/plugins/plugin-magazine/src/containers/PostArticle/PostArticle.tsx) | own | MarkdownView (markdown) | detail |
| [plugin-magazine/PostCard/Card](../../../../packages/plugins/plugin-magazine/src/containers/PostCard/PostCard.tsx) | react-ui |  | card |
| [plugin-magazine/SubscriptionsArticle/SubscriptionStack](../../../../packages/plugins/plugin-magazine/src/containers/SubscriptionsArticle/SubscriptionsArticle.tsx) | own | Mosaic (mosaic), Card | list |

## plugin-map

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-map/MapArticle/MapControl](../../../../packages/plugins/plugin-map/src/containers/MapArticle/MapArticle.tsx) | own | Map (geo) | widget |
| [plugin-map/MapArticle/GlobeControl](../../../../packages/plugins/plugin-map/src/containers/MapArticle/MapArticle.tsx) | own | Globe (geo) | widget |
| [plugin-map/MapSurface/MapArticle](../../../../packages/plugins/plugin-map/src/containers/MapSurface/MapSurface.tsx) | own | Map (geo), Globe (geo) | widget |
| [plugin-map/MapViewEditor/SelectField](../../../../packages/plugins/plugin-map/src/containers/MapViewEditor/MapViewEditor.tsx) | react-ui-form |  | form |
| [plugin-map/MapViewEditor/Form](../../../../packages/plugins/plugin-map/src/containers/MapViewEditor/MapViewEditor.tsx) | react-ui-form |  | form |
| [plugin-map/WorldMapSurface/WorldMap](../../../../packages/plugins/plugin-map/src/containers/WorldMapSurface/WorldMapSurface.tsx) | react-ui-geo |  | widget |

## plugin-markdown

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-markdown/EditableMarkdownCard/MarkdownEditor](../../../../packages/plugins/plugin-markdown/src/containers/EditableMarkdownCard/EditableMarkdownCard.tsx) | own | Editor (editor) | card |
| [plugin-markdown/EditableMarkdownCard/Card](../../../../packages/plugins/plugin-markdown/src/containers/EditableMarkdownCard/EditableMarkdownCard.tsx) | react-ui |  | card |
| [plugin-markdown/EditableMarkdownCard/Editor](../../../../packages/plugins/plugin-markdown/src/containers/EditableMarkdownCard/EditableMarkdownCard.tsx) | react-ui-editor |  | card |
| [plugin-markdown/MarkdownArticle/MarkdownEditor](../../../../packages/plugins/plugin-markdown/src/containers/MarkdownArticle/MarkdownArticle.tsx) | own | Editor (editor) | widget |
| [plugin-markdown/MarkdownArticle/Editor](../../../../packages/plugins/plugin-markdown/src/containers/MarkdownArticle/MarkdownArticle.tsx) | react-ui-editor |  | widget |
| [plugin-markdown/MarkdownCard/MarkdownEditor](../../../../packages/plugins/plugin-markdown/src/containers/MarkdownCard/MarkdownCard.tsx) | own | Editor (editor) | card |
| [plugin-markdown/MarkdownCard/Card](../../../../packages/plugins/plugin-markdown/src/containers/MarkdownCard/MarkdownCard.tsx) | react-ui |  | card |
| [plugin-markdown/MarkdownCard/Editor](../../../../packages/plugins/plugin-markdown/src/containers/MarkdownCard/MarkdownCard.tsx) | react-ui-editor |  | card |
| [plugin-markdown/MarkdownSettings/Form](../../../../packages/plugins/plugin-markdown/src/containers/MarkdownSettings/MarkdownSettings.tsx) | react-ui-form |  | settings |

## plugin-meeting

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-meeting/MeetingArticle/Surface](../../../../packages/plugins/plugin-meeting/src/containers/MeetingArticle/MeetingArticle.tsx) | app-framework |  | tabs |
| [plugin-meeting/MeetingList/Listbox](../../../../packages/plugins/plugin-meeting/src/containers/MeetingList/MeetingList.tsx) | react-ui-list |  | list |

## plugin-messenger

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-messenger/MessengerCompanion/NotificationsPanel](../../../../packages/plugins/plugin-messenger/src/containers/MessengerCompanion/MessengerCompanion.tsx) | own | CardTile (card), Card, Row (card), Mosaic (mosaic) | list |
| [plugin-messenger/MessengerCompanion/Surface](../../../../packages/plugins/plugin-messenger/src/containers/MessengerCompanion/MessengerCompanion.tsx) | app-framework |  | list |

## plugin-mobile

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-mobile/MobileLayout/DebugOverlay](../../../../packages/plugins/plugin-mobile/src/containers/MobileLayout/MobileDeckLayout.tsx) | own |  | chrome |
| [plugin-mobile/MobileLayout/Loading](../../../../packages/plugins/plugin-mobile/src/containers/MobileLayout/MobileDeckLayout.tsx) | own |  | chrome |
| [plugin-mobile/MobileLayout/MobileAppBar](../../../../packages/plugins/plugin-mobile/src/containers/MobileLayout/MobileDeckLayout.tsx) | own |  | chrome |
| [plugin-mobile/MobileLayout/NavigationStack](../../../../packages/plugins/plugin-mobile/src/containers/MobileLayout/MobileDeckLayout.tsx) | own |  | chrome |
| [plugin-mobile/MobileLayout/MobileNavBar](../../../../packages/plugins/plugin-mobile/src/containers/MobileLayout/MobileDeckLayout.tsx) | own |  | chrome |
| [plugin-mobile/MobileLayout/Overlays](../../../../packages/plugins/plugin-mobile/src/containers/MobileLayout/MobileDeckLayout.tsx) | plugin-deck |  | chrome |
| [plugin-mobile/MobileLayout/Splitter](../../../../packages/plugins/plugin-mobile/src/containers/MobileLayout/MobileDeckLayout.tsx) | react-ui |  | chrome |
| [plugin-mobile/MobileLayout/Surface](../../../../packages/plugins/plugin-mobile/src/containers/MobileLayout/MobileDeckLayout.tsx) | app-framework |  | chrome |

## plugin-native

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-native/NativeSettings/Form](../../../../packages/plugins/plugin-native/src/containers/NativeSettings/NativeSettings.tsx) | react-ui-form |  | settings |

## plugin-navtree

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-navtree/CommandsDialogContent/Dialog](../../../../packages/plugins/plugin-navtree/src/containers/CommandsDialogContent/CommandsDialogContent.tsx) | react-ui |  | dialog |
| [plugin-navtree/CommandsDialogContent/SearchList](../../../../packages/plugins/plugin-navtree/src/containers/CommandsDialogContent/CommandsDialogContent.tsx) | react-ui-search |  | dialog |
| [plugin-navtree/CommandsTrigger/-](../../../../packages/plugins/plugin-navtree/src/containers/CommandsTrigger/CommandsTrigger.tsx) |  |  | chrome |
| [plugin-navtree/ContextMenuRoot/-](../../../../packages/plugins/plugin-navtree/src/containers/ContextMenuRoot/ContextMenuRoot.tsx) |  |  | chrome |
| [plugin-navtree/NavTreeContainer/NavTree](../../../../packages/plugins/plugin-navtree/src/containers/NavTreeContainer/NavTreeContainer.tsx) | own | Tabs, DxAvatar (lit-ui), Tree (list) | list |
| [plugin-navtree/NavTreeContainer/Surface](../../../../packages/plugins/plugin-navtree/src/containers/NavTreeContainer/NavTreeContainer.tsx) | app-framework |  | list |
| [plugin-navtree/NavTreeDocumentTitle/-](../../../../packages/plugins/plugin-navtree/src/containers/NavTreeDocumentTitle/NavTreeDocumentTitle.tsx) |  |  | chrome |

## plugin-observability

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-observability/ObservabilitySettings/Form](../../../../packages/plugins/plugin-observability/src/containers/ObservabilitySettings/ObservabilitySettings.tsx) | react-ui-form |  | settings |

## plugin-onboarding

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-onboarding/WelcomeContainer/Tabs](../../../../packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.tsx) | react-ui |  | chrome |

## plugin-payments

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-payments/PaymentsSettings/Form](../../../../packages/plugins/plugin-payments/src/containers/PaymentsSettings/PaymentsSettings.tsx) | react-ui-form |  | settings |

## plugin-pipeline

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-pipeline/PipelineArticle/PipelineComponent](../../../../packages/plugins/plugin-pipeline/src/containers/PipelineArticle/PipelineArticle.tsx) | own | Board (mosaic), Mosaic (mosaic), Card | board |
| [plugin-pipeline/PipelineArticle/Surface](../../../../packages/plugins/plugin-pipeline/src/containers/PipelineArticle/PipelineArticle.tsx) | app-framework |  | board |
| [plugin-pipeline/PipelineProperties/Form](../../../../packages/plugins/plugin-pipeline/src/containers/PipelineProperties/PipelineProperties.tsx) | react-ui-form |  | form |
| [plugin-pipeline/PipelineProperties/OrderedList](../../../../packages/plugins/plugin-pipeline/src/containers/PipelineProperties/PipelineProperties.tsx) | react-ui-list |  | form |
| [plugin-pipeline/PipelineProperties/ViewEditor](../../../../packages/plugins/plugin-pipeline/src/containers/PipelineProperties/PipelineProperties.tsx) | react-ui-form |  | form |

## plugin-presenter

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-presenter/DocumentArticle/Deck](../../../../packages/plugins/plugin-presenter/src/containers/DocumentArticle/DocumentArticle.tsx) | own | SlideThemeProvider (slides), SlideFooterProvider (slides), SlideCanvas (slides), MarkdownSlide (slides), Surface, SlidePositionProvider (slides), SlideThemeScope (slides), SlideFooterLayer (slides), Listbox (list) | widget |
| [plugin-presenter/PresentationArticle/Deck](../../../../packages/plugins/plugin-presenter/src/containers/PresentationArticle/PresentationArticle.tsx) | own | SlideThemeProvider (slides), SlideFooterProvider (slides), SlideCanvas (slides), MarkdownSlide (slides), Surface, SlidePositionProvider (slides), SlideThemeScope (slides), SlideFooterLayer (slides), Listbox (list) | widget |
| [plugin-presenter/PresentationArticle/AddSlideButton](../../../../packages/plugins/plugin-presenter/src/containers/PresentationArticle/PresentationArticle.tsx) | own | Popover, Listbox (list), SlideCanvas (slides), MarkdownSlide (slides), Surface, SlidePositionProvider (slides), SlideThemeScope (slides), SlideFooterProvider (slides), SlideFooterLayer (slides) | widget |
| [plugin-presenter/PresentationArticle/SectionPicker](../../../../packages/plugins/plugin-presenter/src/containers/PresentationArticle/PresentationArticle.tsx) | own | ObjectPicker (form) | widget |
| [plugin-presenter/PresentationArticle/PresentedOverlay](../../../../packages/plugins/plugin-presenter/src/containers/PresentationArticle/PresentationArticle.tsx) | own | Surface | widget |
| [plugin-presenter/PresentationArticle/Surface](../../../../packages/plugins/plugin-presenter/src/containers/PresentationArticle/PresentationArticle.tsx) | app-framework |  | widget |
| [plugin-presenter/PresentationProperties/Form](../../../../packages/plugins/plugin-presenter/src/containers/PresentationProperties/PresentationProperties.tsx) | react-ui-form |  | form |
| [plugin-presenter/PresentationProperties/ColorField](../../../../packages/plugins/plugin-presenter/src/containers/PresentationProperties/PresentationProperties.tsx) | react-ui-form |  | form |
| [plugin-presenter/PresentedOverlay/SpeakerNotes](../../../../packages/plugins/plugin-presenter/src/containers/PresentedOverlay/PresentedOverlay.tsx) | own |  | widget |
| [plugin-presenter/PresentedOverlay/PopupWindow](../../../../packages/plugins/plugin-presenter/src/containers/PresentedOverlay/PresentedOverlay.tsx) | own |  | widget |
| [plugin-presenter/PresentedOverlay/Surface](../../../../packages/plugins/plugin-presenter/src/containers/PresentedOverlay/PresentedOverlay.tsx) | app-framework |  | widget |
| [plugin-presenter/SlideArticle/-](../../../../packages/plugins/plugin-presenter/src/containers/SlideArticle/SlideArticle.tsx) |  |  | widget |
| [plugin-presenter/SlideEditorArticle/SlideToolbar](../../../../packages/plugins/plugin-presenter/src/containers/SlideEditorArticle/SlideEditorArticle.tsx) | own | Popover, Listbox (list), ObjectPicker (form), SlideCanvas (slides), MarkdownSlide (slides), Surface, SlidePositionProvider (slides), SlideThemeScope (slides), SlideFooterProvider (slides), SlideFooterLayer (slides) | widget |
| [plugin-presenter/SlideEditorArticle/Editor](../../../../packages/plugins/plugin-presenter/src/containers/SlideEditorArticle/SlideEditorArticle.tsx) | react-ui-editor |  | widget |
| [plugin-presenter/SlideEditorArticle/TemplateEditor](../../../../packages/plugins/plugin-presenter/src/containers/SlideEditorArticle/SlideEditorArticle.tsx) | react-ui-slides |  | widget |
| [plugin-presenter/SlideObjectArticle/SlidePreviewArticle](../../../../packages/plugins/plugin-presenter/src/containers/SlideObjectArticle/SlideObjectArticle.tsx) | own | SlideEditor (slides), SlideCanvas (slides), MarkdownSlide (slides), Surface, SlidePositionProvider (slides), SlideThemeScope (slides), SlideFooterProvider (slides), SlideFooterLayer (slides) | widget |
| [plugin-presenter/SlideObjectArticle/SlideEditorArticle](../../../../packages/plugins/plugin-presenter/src/containers/SlideObjectArticle/SlideObjectArticle.tsx) | own | Editor (editor), TemplateEditor (slides), Popover, Listbox (list), ObjectPicker (form), SlideCanvas (slides), MarkdownSlide (slides), Surface, SlidePositionProvider (slides), SlideThemeScope (slides), SlideFooterProvider (slides), SlideFooterLayer (slides) | widget |
| [plugin-presenter/SlideObjectArticle/Surface](../../../../packages/plugins/plugin-presenter/src/containers/SlideObjectArticle/SlideObjectArticle.tsx) | app-framework |  | widget |
| [plugin-presenter/SlidePreviewArticle/Slide](../../../../packages/plugins/plugin-presenter/src/containers/SlidePreviewArticle/SlidePreviewArticle.tsx) | own | SlideCanvas (slides), MarkdownSlide (slides), Surface, SlidePositionProvider (slides), SlideThemeScope (slides), SlideFooterProvider (slides), SlideFooterLayer (slides) | widget |
| [plugin-presenter/SlidePreviewArticle/SlideEditor](../../../../packages/plugins/plugin-presenter/src/containers/SlidePreviewArticle/SlidePreviewArticle.tsx) | react-ui-slides |  | widget |
| [plugin-presenter/TemplateArticle/TemplateEditor](../../../../packages/plugins/plugin-presenter/src/containers/TemplateArticle/TemplateArticle.tsx) | react-ui-slides |  | widget |

## plugin-projects

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-projects/MoveTaskDialog/MoveTaskPanel](../../../../packages/plugins/plugin-projects/src/containers/MoveTaskDialog/MoveTaskDialog.tsx) | own | SearchList (search) | dialog |
| [plugin-projects/MoveTaskDialog/Dialog](../../../../packages/plugins/plugin-projects/src/containers/MoveTaskDialog/MoveTaskDialog.tsx) | react-ui |  | dialog |
| [plugin-projects/ProjectArticle/ObjectGallery](../../../../packages/plugins/plugin-projects/src/containers/ProjectArticle/ProjectArticle.tsx) | own | Masonry (masonry), Card, Surface | tabs |
| [plugin-projects/ProjectArticle/ProjectPipeline](../../../../packages/plugins/plugin-projects/src/containers/ProjectArticle/ProjectArticle.tsx) | own | Gantt (trace) | tabs |
| [plugin-projects/ProjectArticle/Form](../../../../packages/plugins/plugin-projects/src/containers/ProjectArticle/ProjectArticle.tsx) | react-ui-form |  | tabs |
| [plugin-projects/ProjectArticle/InstructionsEditor](../../../../packages/plugins/plugin-projects/src/containers/ProjectArticle/ProjectArticle.tsx) | plugin-routine |  | tabs |
| [plugin-projects/ProjectArticle/Tabs](../../../../packages/plugins/plugin-projects/src/containers/ProjectArticle/ProjectArticle.tsx) | react-ui |  | tabs |
| [plugin-projects/ProjectArticle/Surface](../../../../packages/plugins/plugin-projects/src/containers/ProjectArticle/ProjectArticle.tsx) | app-framework |  | tabs |
| [plugin-projects/ProjectArticle/Splitter](../../../../packages/plugins/plugin-projects/src/containers/ProjectArticle/ProjectArticle.tsx) | react-ui |  | tabs |
| [plugin-projects/ProjectBranchArticle/Containers](../../../../packages/plugins/plugin-projects/src/containers/ProjectBranchArticle/ProjectBranchArticle.tsx) | plugin-space |  | list |
| [plugin-projects/SpecCompanion/DefinitionGraph](../../../../packages/plugins/plugin-projects/src/containers/SpecCompanion/SpecCompanion.tsx) | own | Card, ViewNodeView (canvas), Document2DView (canvas-editor) | tabs |
| [plugin-projects/SpecCompanion/DefinitionFocus](../../../../packages/plugins/plugin-projects/src/containers/SpecCompanion/SpecCompanion.tsx) | own |  | tabs |
| [plugin-projects/SpecCompanion/ReviewPanel](../../../../packages/plugins/plugin-projects/src/containers/SpecCompanion/SpecCompanion.tsx) | own | MarkdownView (markdown), Mosaic (mosaic), Card | tabs |
| [plugin-projects/SpecCompanion/DecisionCursor](../../../../packages/plugins/plugin-projects/src/containers/SpecCompanion/SpecCompanion.tsx) | own | Card | tabs |
| [plugin-projects/SpecCompanion/DecisionLedger](../../../../packages/plugins/plugin-projects/src/containers/SpecCompanion/SpecCompanion.tsx) | own | Card, AlertDialog, TaskQuestion (task) | tabs |
| [plugin-projects/SpecCompanion/Surface](../../../../packages/plugins/plugin-projects/src/containers/SpecCompanion/SpecCompanion.tsx) | app-framework |  | tabs |
| [plugin-projects/SpecDocumentArticle/SpecDocumentEditor](../../../../packages/plugins/plugin-projects/src/containers/SpecDocumentArticle/SpecDocumentArticle.tsx) | own | Editor (editor) | widget |
| [plugin-projects/SpecDocumentArticle/Editor](../../../../packages/plugins/plugin-projects/src/containers/SpecDocumentArticle/SpecDocumentArticle.tsx) | react-ui-editor |  | widget |

## plugin-pwa

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-pwa/PwaSettings/Form](../../../../packages/plugins/plugin-pwa/src/containers/PwaSettings/PwaSettings.tsx) | react-ui-form |  | settings |

## plugin-qa

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-qa/TestPlanArticle/RunRow](../../../../packages/plugins/plugin-qa/src/containers/TestPlanArticle/TestPlanArticle.tsx) | own |  | list |
| [plugin-qa/TestRunArticle/StatusBadge](../../../../packages/plugins/plugin-qa/src/containers/TestRunArticle/TestRunArticle.tsx) | own |  | list |
| [plugin-qa/TestRunArticle/RunResults](../../../../packages/plugins/plugin-qa/src/containers/TestRunArticle/TestRunArticle.tsx) | own |  | list |

## plugin-recorder

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-recorder/PresentationRecordingsArticle/RecordingsPanel](../../../../packages/plugins/plugin-recorder/src/containers/PresentationRecordingsArticle/PresentationRecordingsArticle.tsx) | own |  | master-detail |
| [plugin-recorder/PresentationRecordingsArticle/TakePlayer](../../../../packages/plugins/plugin-recorder/src/containers/PresentationRecordingsArticle/PresentationRecordingsArticle.tsx) | own |  | master-detail |
| [plugin-recorder/PresentationRecordingsArticle/RecordingList](../../../../packages/plugins/plugin-recorder/src/containers/PresentationRecordingsArticle/PresentationRecordingsArticle.tsx) | own | Listbox (list) | master-detail |
| [plugin-recorder/RecordButton/-](../../../../packages/plugins/plugin-recorder/src/containers/RecordButton/RecordButton.tsx) |  |  | chrome |
| [plugin-recorder/RecorderSettings/LevelMeter](../../../../packages/plugins/plugin-recorder/src/containers/RecorderSettings/RecorderSettings.tsx) | own |  | settings |
| [plugin-recorder/RecorderSettings/Form](../../../../packages/plugins/plugin-recorder/src/containers/RecorderSettings/RecorderSettings.tsx) | react-ui-form |  | settings |
| [plugin-recorder/RecordingOverlay/LevelMeter](../../../../packages/plugins/plugin-recorder/src/containers/RecordingOverlay/RecordingOverlay.tsx) | own |  | chrome |
| [plugin-recorder/SlideRecordingsArticle/RecordingsPanel](../../../../packages/plugins/plugin-recorder/src/containers/SlideRecordingsArticle/SlideRecordingsArticle.tsx) | own |  | master-detail |
| [plugin-recorder/SlideRecordingsArticle/TakePlayer](../../../../packages/plugins/plugin-recorder/src/containers/SlideRecordingsArticle/SlideRecordingsArticle.tsx) | own |  | master-detail |
| [plugin-recorder/SlideRecordingsArticle/RecordingList](../../../../packages/plugins/plugin-recorder/src/containers/SlideRecordingsArticle/SlideRecordingsArticle.tsx) | own | Listbox (list) | master-detail |
| [plugin-recorder/TakePlayer/-](../../../../packages/plugins/plugin-recorder/src/containers/TakePlayer/TakePlayer.tsx) |  |  | widget |

## plugin-registry

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-registry/BaseRegistryArticle/SearchBar](../../../../packages/plugins/plugin-registry/src/containers/BaseRegistryArticle/BaseRegistryArticle.tsx) | own |  | list |
| [plugin-registry/BaseRegistryArticle/PluginList](../../../../packages/plugins/plugin-registry/src/containers/BaseRegistryArticle/BaseRegistryArticle.tsx) | own | Card, Popover | list |
| [plugin-registry/LoadPluginDialog/Dialog](../../../../packages/plugins/plugin-registry/src/containers/LoadPluginDialog/LoadPluginDialog.tsx) | react-ui |  | dialog |
| [plugin-registry/PluginArticle/PluginDetail](../../../../packages/plugins/plugin-registry/src/containers/PluginArticle/PluginArticle.tsx) | own | MarkdownView (markdown), Carousel, Popover | detail |
| [plugin-registry/PluginArticle/PluginScope](../../../../packages/plugins/plugin-registry/src/containers/PluginArticle/PluginArticle.tsx) | own |  | detail |
| [plugin-registry/PublicRegistryArticle/BaseRegistryArticle](../../../../packages/plugins/plugin-registry/src/containers/PublicRegistryArticle/PublicRegistryArticle.tsx) | own | Card, Popover | list |
| [plugin-registry/RegistryArticle/BaseRegistryArticle](../../../../packages/plugins/plugin-registry/src/containers/RegistryArticle/RegistryArticle.tsx) | own | Card, Popover | list |
| [plugin-registry/RegistrySettingsContainer/RegistrySettings](../../../../packages/plugins/plugin-registry/src/containers/RegistrySettingsContainer/RegistrySettingsContainer.tsx) | own | Form (form), AlertDialog | settings |
| [plugin-registry/SpacePluginsSettings/SpacePluginsPanel](../../../../packages/plugins/plugin-registry/src/containers/SpacePluginsSettings/SpacePluginsSettings.tsx) | own | Form (form) | settings |
| [plugin-registry/SpaceServicesRegistries/ServiceRegistries](../../../../packages/plugins/plugin-registry/src/containers/SpaceServicesRegistries/SpaceServicesRegistries.tsx) | own | Card | list |
| [plugin-registry/SpaceServicesSettings/ServicesPanel](../../../../packages/plugins/plugin-registry/src/containers/SpaceServicesSettings/SpaceServicesSettings.tsx) | own | Card | settings |

## plugin-review

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-review/CommentsArticle/CommentThread](../../../../packages/plugins/plugin-review/src/containers/CommentsArticle/CommentsArticle.tsx) | own | Thread (thread), Message (thread) | tabs |
| [plugin-review/CommentsArticle/Suggestions](../../../../packages/plugins/plugin-review/src/containers/CommentsArticle/CommentsArticle.tsx) | own | Thread (thread), Message (thread) | tabs |
| [plugin-review/CommentsArticle/Card](../../../../packages/plugins/plugin-review/src/containers/CommentsArticle/CommentsArticle.tsx) | react-ui |  | tabs |
| [plugin-review/CommentsArticle/Surface](../../../../packages/plugins/plugin-review/src/containers/CommentsArticle/CommentsArticle.tsx) | app-framework |  | tabs |
| [plugin-review/CommentsArticle/Tabs](../../../../packages/plugins/plugin-review/src/containers/CommentsArticle/CommentsArticle.tsx) | react-ui |  | tabs |
| [plugin-review/ObjectHistory/Timeline](../../../../packages/plugins/plugin-review/src/containers/ObjectHistory/ObjectHistory.tsx) | react-ui-trace |  | list |

## plugin-routine

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-routine/RoutineArticle/RoutineForm](../../../../packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx) | own | RefField (form), Form (form) | tabs |
| [plugin-routine/RoutineArticle/PipelineSummary](../../../../packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx) | own |  | tabs |
| [plugin-routine/RoutineArticle/PipelinePanel](../../../../packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx) | own | Hypercube (explorer) | tabs |
| [plugin-routine/RoutineArticle/PipelineItems](../../../../packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx) | own | StatusList (list), Card | tabs |
| [plugin-routine/RoutineArticle/Tabs](../../../../packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx) | react-ui |  | tabs |
| [plugin-routine/RoutineArticle/Surface](../../../../packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx) | app-framework |  | tabs |
| [plugin-routine/RoutineSettings/Form](../../../../packages/plugins/plugin-routine/src/containers/RoutineSettings/RoutineSettings.tsx) | react-ui-form |  | settings |
| [plugin-routine/RoutineTraceCompanion/Accordion](../../../../packages/plugins/plugin-routine/src/containers/RoutineTraceCompanion/RoutineTraceCompanion.tsx) | react-ui |  | list |
| [plugin-routine/RoutineTraceCompanion/JsonHighlighter](../../../../packages/plugins/plugin-routine/src/containers/RoutineTraceCompanion/RoutineTraceCompanion.tsx) | react-ui-syntax-highlighter |  | list |
| [plugin-routine/SkillArticle/TemplateEditor](../../../../packages/plugins/plugin-routine/src/containers/SkillArticle/SkillArticle.tsx) | own | Editor (editor) | widget |

## plugin-sample

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-sample/SampleArticle/SampleItemView](../../../../packages/plugins/plugin-sample/src/containers/SampleArticle.tsx) | own | Form (form) | form |
| [plugin-sample/SampleCompanionPanel/RelatedItemsList](../../../../packages/plugins/plugin-sample/src/containers/SampleCompanionPanel.tsx) | own | Listbox (list) | list |
| [plugin-sample/SampleDeckCompanion/ActiveSpacePanel](../../../../packages/plugins/plugin-sample/src/containers/SampleDeckCompanion.tsx) | own |  | list |
| [plugin-sample/SampleProperties/-](../../../../packages/plugins/plugin-sample/src/containers/SampleProperties.tsx) |  |  | form |

## plugin-sandbox

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-sandbox/RepositoryArticle/RepositoryViewer](../../../../packages/plugins/plugin-sandbox/src/containers/RepositoryArticle/RepositoryArticle.tsx) | own | Tree (list), SyntaxHighlighter (syntax-highlighter) | master-detail |

## plugin-script

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-script/DeploymentDialog/Dialog](../../../../packages/plugins/plugin-script/src/containers/DeploymentDialog/DeploymentDialog.tsx) | react-ui |  | dialog |
| [plugin-script/NotebookArticle/NotebookMenu](../../../../packages/plugins/plugin-script/src/containers/NotebookArticle/NotebookArticle.tsx) | own |  | list |
| [plugin-script/NotebookArticle/NotebookStack](../../../../packages/plugins/plugin-script/src/containers/NotebookArticle/NotebookArticle.tsx) | own | QueryEditor (query), Surface, TemplateEditor (plugin-routine), Editor (editor), Mosaic (mosaic) | list |
| [plugin-script/ScriptArticle/ScriptToolbar](../../../../packages/plugins/plugin-script/src/containers/ScriptArticle/ScriptArticle.tsx) | own |  | widget |
| [plugin-script/ScriptArticle/TypescriptEditor](../../../../packages/plugins/plugin-script/src/containers/ScriptArticle/ScriptArticle.tsx) | own | Editor (editor) | widget |
| [plugin-script/ScriptArticle/RunOutput](../../../../packages/plugins/plugin-script/src/containers/ScriptArticle/ScriptArticle.tsx) | own |  | widget |
| [plugin-script/ScriptProperties/Form](../../../../packages/plugins/plugin-script/src/containers/ScriptProperties/ScriptProperties.tsx) | react-ui-form |  | form |
| [plugin-script/ScriptSettings/Form](../../../../packages/plugins/plugin-script/src/containers/ScriptSettings/ScriptSettings.tsx) | react-ui-form |  | settings |
| [plugin-script/TestContainer/TestPanel](../../../../packages/plugins/plugin-script/src/containers/TestContainer/TestContainer.tsx) | own | JsonHighlighter (syntax-highlighter) | widget |

## plugin-search

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-search/SearchArticle/SearchResultStack](../../../../packages/plugins/plugin-search/src/containers/SearchArticle/SearchArticle.tsx) | own | Mosaic (mosaic), Highlighted (search), Surface | list |
| [plugin-search/SearchArticle/SearchList](../../../../packages/plugins/plugin-search/src/containers/SearchArticle/SearchArticle.tsx) | react-ui-search |  | list |
| [plugin-search/SearchDialog/Dialog](../../../../packages/plugins/plugin-search/src/containers/SearchDialog/SearchDialog.tsx) | react-ui |  | dialog |
| [plugin-search/SearchDialog/SearchList](../../../../packages/plugins/plugin-search/src/containers/SearchDialog/SearchDialog.tsx) | react-ui-search |  | dialog |

## plugin-sequencer

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-sequencer/ScoreArticle/TrackList](../../../../packages/plugins/plugin-sequencer/src/containers/ScoreArticle/ScoreArticle.tsx) | own | Listbox (list) | widget |
| [plugin-sequencer/ScoreArticle/SequenceGrid](../../../../packages/plugins/plugin-sequencer/src/containers/ScoreArticle/ScoreArticle.tsx) | own |  | widget |
| [plugin-sequencer/ScoreArticle/Oscilloscope](../../../../packages/plugins/plugin-sequencer/src/containers/ScoreArticle/ScoreArticle.tsx) | react-ui-audio |  | widget |

## plugin-settings

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-settings/DefaultSettings/Form](../../../../packages/plugins/plugin-settings/src/containers/DefaultSettings/DefaultSettings.tsx) | react-ui-form |  | settings |

## plugin-sheet

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-sheet/ChartArticle/ChartView](../../../../packages/plugins/plugin-sheet/src/containers/ChartArticle/ChartArticle.tsx) | own |  | widget |
| [plugin-sheet/RangeList/FormattingToolbar](../../../../packages/plugins/plugin-sheet/src/containers/RangeList/RangeList.tsx) | own |  | list |
| [plugin-sheet/RangeList/Form](../../../../packages/plugins/plugin-sheet/src/containers/RangeList/RangeList.tsx) | react-ui-form |  | list |
| [plugin-sheet/RangeList/OrderedList](../../../../packages/plugins/plugin-sheet/src/containers/RangeList/RangeList.tsx) | react-ui-list |  | list |
| [plugin-sheet/SheetArticle/Sheet](../../../../packages/plugins/plugin-sheet/src/containers/SheetArticle/SheetArticle.tsx) | own | Grid (grid), GridCellEditor (grid), FitWidthBox (grid) | widget |
| [plugin-sheet/SheetCard/SheetPreview](../../../../packages/plugins/plugin-sheet/src/containers/SheetCard/SheetCard.tsx) | own | Grid (grid), GridCellEditor (grid), FitWidthBox (grid) | card |
| [plugin-sheet/SheetCard/Card](../../../../packages/plugins/plugin-sheet/src/containers/SheetCard/SheetCard.tsx) | react-ui |  | card |
| [plugin-sheet/SheetChartsCompanion/SheetCharts](../../../../packages/plugins/plugin-sheet/src/containers/SheetChartsCompanion/SheetChartsCompanion.tsx) | own |  | widget |

## plugin-sidekick

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-sidekick/SidekickArticle/DayAhead](../../../../packages/plugins/plugin-sidekick/src/containers/SidekickArticle/SidekickArticle.tsx) | own |  | dashboard |
| [plugin-sidekick/SidekickArticle/ActionItems](../../../../packages/plugins/plugin-sidekick/src/containers/SidekickArticle/SidekickArticle.tsx) | own |  | dashboard |
| [plugin-sidekick/SidekickArticle/ProfileGrid](../../../../packages/plugins/plugin-sidekick/src/containers/SidekickArticle/SidekickArticle.tsx) | own | Masonry (masonry), Card | dashboard |
| [plugin-sidekick/SidekickArticle/ProfileSummary](../../../../packages/plugins/plugin-sidekick/src/containers/SidekickArticle/SidekickArticle.tsx) | own |  | dashboard |
| [plugin-sidekick/SidekickArticle/Permissions](../../../../packages/plugins/plugin-sidekick/src/containers/SidekickArticle/SidekickArticle.tsx) | own |  | dashboard |

## plugin-space

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-space/AddToCollectionDialog/Dialog](../../../../packages/plugins/plugin-space/src/containers/AddToCollectionDialog/AddToCollectionDialog.tsx) | react-ui |  | dialog |
| [plugin-space/AddToCollectionDialog/SearchList](../../../../packages/plugins/plugin-space/src/containers/AddToCollectionDialog/AddToCollectionDialog.tsx) | react-ui-search |  | dialog |
| [plugin-space/CollectionArticle/SearchList](../../../../packages/plugins/plugin-space/src/containers/CollectionArticle/CollectionArticle.tsx) | react-ui-search |  | list |
| [plugin-space/CollectionArticle/Mosaic](../../../../packages/plugins/plugin-space/src/containers/CollectionArticle/CollectionArticle.tsx) | react-ui-mosaic |  | list |
| [plugin-space/CollectionArticle/Card](../../../../packages/plugins/plugin-space/src/containers/CollectionArticle/CollectionArticle.tsx) | react-ui |  | list |
| [plugin-space/CollectionSection/-](../../../../packages/plugins/plugin-space/src/containers/CollectionSection/CollectionSection.tsx) |  |  | chrome |
| [plugin-space/CreateSpaceDialog/Dialog](../../../../packages/plugins/plugin-space/src/containers/CreateSpaceDialog/CreateSpaceDialog.tsx) | react-ui |  | dialog |
| [plugin-space/CreateSpaceDialog/Form](../../../../packages/plugins/plugin-space/src/containers/CreateSpaceDialog/CreateSpaceDialog.tsx) | react-ui-form |  | dialog |
| [plugin-space/CreateSpaceDialog/Listbox](../../../../packages/plugins/plugin-space/src/containers/CreateSpaceDialog/CreateSpaceDialog.tsx) | react-ui-list |  | dialog |
| [plugin-space/DefaultProperties/ObjectProperties](../../../../packages/plugins/plugin-space/src/containers/DefaultProperties/DefaultProperties.tsx) | react-ui-form |  | form |
| [plugin-space/DefaultProperties/Surface](../../../../packages/plugins/plugin-space/src/containers/DefaultProperties/DefaultProperties.tsx) | app-framework |  | form |
| [plugin-space/DeleteSpaceDialog/AlertDialog](../../../../packages/plugins/plugin-space/src/containers/DeleteSpaceDialog/DeleteSpaceDialog.tsx) | react-ui |  | dialog |
| [plugin-space/ImportSpaceDialog/Dialog](../../../../packages/plugins/plugin-space/src/containers/ImportSpaceDialog/ImportSpaceDialog.tsx) | react-ui |  | dialog |
| [plugin-space/ImportSpaceDialog/FileUploader](../../../../packages/plugins/plugin-space/src/containers/ImportSpaceDialog/ImportSpaceDialog.tsx) | react-drag-drop-files |  | dialog |
| [plugin-space/JoinDialog/Dialog](../../../../packages/plugins/plugin-space/src/containers/JoinDialog/JoinDialog.tsx) | react-ui |  | dialog |
| [plugin-space/JoinDialog/JoinPanel](../../../../packages/plugins/plugin-space/src/containers/JoinDialog/JoinDialog.tsx) | shell |  | dialog |
| [plugin-space/MembersCompanion/PresenceList](../../../../packages/plugins/plugin-space/src/containers/MembersCompanion/MembersCompanion.tsx) | own | Listbox (list) | list |
| [plugin-space/MembersContainer/Form](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | react-ui-form |  | settings |
| [plugin-space/MembersContainer/SpaceMemberList](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | shell |  | settings |
| [plugin-space/MembersContainer/Surface](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | app-framework |  | settings |
| [plugin-space/MembersContainer/InvitationList](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | shell |  | settings |
| [plugin-space/MembersContainer/BifurcatedAction](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | shell |  | settings |
| [plugin-space/MembersContainer/Viewport](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | shell |  | settings |
| [plugin-space/MembersContainer/Centered](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | shell |  | settings |
| [plugin-space/MembersContainer/Emoji](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | shell |  | settings |
| [plugin-space/MembersContainer/AuthCode](../../../../packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx) | shell |  | settings |
| [plugin-space/MergePreview/Card](../../../../packages/plugins/plugin-space/src/containers/MergePreview/MergePreview.tsx) | react-ui |  | form |
| [plugin-space/MergePreview/ObjectForm](../../../../packages/plugins/plugin-space/src/containers/MergePreview/MergePreview.tsx) | react-ui-form |  | form |
| [plugin-space/ObjectCardStack/Mosaic](../../../../packages/plugins/plugin-space/src/containers/ObjectCardStack/ObjectCardStack.tsx) | react-ui-mosaic |  | list |
| [plugin-space/ObjectCardStack/Card](../../../../packages/plugins/plugin-space/src/containers/ObjectCardStack/ObjectCardStack.tsx) | react-ui |  | list |
| [plugin-space/ObjectCardStack/ObjectForm](../../../../packages/plugins/plugin-space/src/containers/ObjectCardStack/ObjectCardStack.tsx) | react-ui-form |  | list |
| [plugin-space/ObjectFormDialog/CreateObjectPanel](../../../../packages/plugins/plugin-space/src/containers/ObjectFormDialog/ObjectFormDialog.tsx) | own | ObjectForm (form), Form (form), SearchList (search), Picker (list) | dialog |
| [plugin-space/ObjectFormDialog/Dialog](../../../../packages/plugins/plugin-space/src/containers/ObjectFormDialog/ObjectFormDialog.tsx) | react-ui |  | dialog |
| [plugin-space/ObjectMasonry/Masonry](../../../../packages/plugins/plugin-space/src/containers/ObjectMasonry/ObjectMasonry.tsx) | react-ui-masonry |  | gallery |
| [plugin-space/ObjectMasonry/SearchList](../../../../packages/plugins/plugin-space/src/containers/ObjectMasonry/ObjectMasonry.tsx) | react-ui-search |  | gallery |
| [plugin-space/ObjectMasonry/Card](../../../../packages/plugins/plugin-space/src/containers/ObjectMasonry/ObjectMasonry.tsx) | react-ui |  | gallery |
| [plugin-space/ObjectMasonry/Surface](../../../../packages/plugins/plugin-space/src/containers/ObjectMasonry/ObjectMasonry.tsx) | app-framework |  | gallery |
| [plugin-space/RecordArticle/RelatedTypeFilter](../../../../packages/plugins/plugin-space/src/containers/RecordArticle/RecordArticle.tsx) | own |  | detail |
| [plugin-space/RecordArticle/ObjectCard](../../../../packages/plugins/plugin-space/src/containers/RecordArticle/RecordArticle.tsx) | own | Card, Surface | detail |
| [plugin-space/RecordArticle/Card](../../../../packages/plugins/plugin-space/src/containers/RecordArticle/RecordArticle.tsx) | react-ui |  | detail |
| [plugin-space/RecordArticle/Surface](../../../../packages/plugins/plugin-space/src/containers/RecordArticle/RecordArticle.tsx) | app-framework |  | detail |
| [plugin-space/RecordArticle/Masonry](../../../../packages/plugins/plugin-space/src/containers/RecordArticle/RecordArticle.tsx) | react-ui-masonry |  | detail |
| [plugin-space/RelatedArticle/ObjectCard](../../../../packages/plugins/plugin-space/src/containers/RelatedArticle/RelatedArticle.tsx) | own | Card, Surface | gallery |
| [plugin-space/RelatedArticle/RelatedTypeFilter](../../../../packages/plugins/plugin-space/src/containers/RelatedArticle/RelatedArticle.tsx) | own |  | gallery |
| [plugin-space/RelatedArticle/Masonry](../../../../packages/plugins/plugin-space/src/containers/RelatedArticle/RelatedArticle.tsx) | react-ui-masonry |  | gallery |
| [plugin-space/RenamePopover/ObjectProperties](../../../../packages/plugins/plugin-space/src/containers/RenamePopover/RenamePopover.tsx) | react-ui-form |  | dialog |
| [plugin-space/SchemaContainer/Form](../../../../packages/plugins/plugin-space/src/containers/SchemaContainer/SchemaContainer.tsx) | react-ui-form |  | form |
| [plugin-space/SpaceHomeArticle/Surface](../../../../packages/plugins/plugin-space/src/containers/SpaceHomeArticle/SpaceHomeArticle.tsx) | app-framework |  | dashboard |
| [plugin-space/SpaceHomeDashboard/Dashboard](../../../../packages/plugins/plugin-space/src/containers/SpaceHomeDashboard/SpaceHomeDashboard.tsx) | react-ui-dashboard |  | dashboard |
| [plugin-space/SpaceHomeRecent/Masonry](../../../../packages/plugins/plugin-space/src/containers/SpaceHomeRecent/SpaceHomeRecent.tsx) | react-ui-masonry |  | gallery |
| [plugin-space/SpaceHomeRecent/Card](../../../../packages/plugins/plugin-space/src/containers/SpaceHomeRecent/SpaceHomeRecent.tsx) | react-ui |  | gallery |
| [plugin-space/SpacePresence/Listbox](../../../../packages/plugins/plugin-space/src/containers/SpacePresence/SpacePresence.tsx) | react-ui-list |  | list |
| [plugin-space/SpacePresence/Popover](../../../../packages/plugins/plugin-space/src/containers/SpacePresence/SpacePresence.tsx) | react-ui |  | list |
| [plugin-space/SpaceSettings/Form](../../../../packages/plugins/plugin-space/src/containers/SpaceSettings/SpaceSettings.tsx) | react-ui-form |  | settings |
| [plugin-space/SpaceSettings/Listbox](../../../../packages/plugins/plugin-space/src/containers/SpaceSettings/SpaceSettings.tsx) | react-ui-list |  | settings |
| [plugin-space/SpaceSettingsContainer/Form](../../../../packages/plugins/plugin-space/src/containers/SpaceSettingsContainer/SpaceSettingsContainer.tsx) | react-ui-form |  | settings |
| [plugin-space/SpaceSettingsContainer/IconPicker](../../../../packages/plugins/plugin-space/src/containers/SpaceSettingsContainer/SpaceSettingsContainer.tsx) | react-ui-pickers |  | settings |
| [plugin-space/SpaceSettingsContainer/HuePicker](../../../../packages/plugins/plugin-space/src/containers/SpaceSettingsContainer/SpaceSettingsContainer.tsx) | react-ui-pickers |  | settings |
| [plugin-space/SpaceSettingsContainer/Dialog](../../../../packages/plugins/plugin-space/src/containers/SpaceSettingsContainer/SpaceSettingsContainer.tsx) | react-ui |  | settings |
| [plugin-space/SyncStatus/Popover](../../../../packages/plugins/plugin-space/src/containers/SyncStatus/SyncStatus.tsx) | react-ui |  | chrome |
| [plugin-space/SyncStatus/StatusBar](../../../../packages/plugins/plugin-space/src/containers/SyncStatus/SyncStatus.tsx) | plugin-status-bar |  | chrome |
| [plugin-space/TypeArticle/ObjectMasonry](../../../../packages/plugins/plugin-space/src/containers/TypeArticle/TypeArticle.tsx) | own | Masonry (masonry), SearchList (search), Card, Surface | tabs |
| [plugin-space/TypeArticle/SearchList](../../../../packages/plugins/plugin-space/src/containers/TypeArticle/TypeArticle.tsx) | react-ui-search |  | tabs |
| [plugin-space/TypeArticle/Tabs](../../../../packages/plugins/plugin-space/src/containers/TypeArticle/TypeArticle.tsx) | react-ui |  | tabs |
| [plugin-space/TypeArticle/DynamicTable](../../../../packages/plugins/plugin-space/src/containers/TypeArticle/TypeArticle.tsx) | react-ui-table |  | tabs |
| [plugin-space/ViewEditor/ViewEditor](../../../../packages/plugins/plugin-space/src/containers/ViewEditor/ViewEditor.tsx) | react-ui-form |  | form |

## plugin-stack

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-stack/StackArticle/Stack](../../../../packages/plugins/plugin-stack/src/containers/StackArticle/StackArticle.tsx) | own | Mosaic (mosaic), Surface | list |
| [plugin-stack/StackArticle/Mosaic](../../../../packages/plugins/plugin-stack/src/containers/StackArticle/StackArticle.tsx) | react-ui-mosaic |  | list |

## plugin-status-bar

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-status-bar/StatusBarActions/VersionNumber](../../../../packages/plugins/plugin-status-bar/src/containers/StatusBarActions/StatusBarActions.tsx) | own |  | chrome |
| [plugin-status-bar/StatusBarPanel/Surface](../../../../packages/plugins/plugin-status-bar/src/containers/StatusBarPanel/StatusBarPanel.tsx) | app-framework |  | chrome |
| [plugin-status-bar/VersionNumber/StatusBar](../../../../packages/plugins/plugin-status-bar/src/containers/VersionNumber/VersionNumber.tsx) | own |  | chrome |

## plugin-stream-deck

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-stream-deck/StreamDeckDashboard/VirtualStreamDeck](../../../../packages/plugins/plugin-stream-deck/src/containers/StreamDeckDashboard/StreamDeckDashboard.tsx) | own |  | widget |

## plugin-studio

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-studio/FrameCompanion/FrameDetail](../../../../packages/plugins/plugin-studio/src/containers/FrameCompanion/FrameCompanion.tsx) | own | Form (form) | tabs |
| [plugin-studio/GalleryArticle/GalleryImage](../../../../packages/plugins/plugin-studio/src/containers/GalleryArticle/GalleryArticle.tsx) | own | Card | gallery |
| [plugin-studio/GalleryArticle/Card](../../../../packages/plugins/plugin-studio/src/containers/GalleryArticle/GalleryArticle.tsx) | react-ui |  | gallery |
| [plugin-studio/GalleryArticle/Masonry](../../../../packages/plugins/plugin-studio/src/containers/GalleryArticle/GalleryArticle.tsx) | react-ui-masonry |  | gallery |
| [plugin-studio/LightboxArticle/Board](../../../../packages/plugins/plugin-studio/src/containers/LightboxArticle/LightboxArticle.tsx) | react-ui-board |  | gallery |
| [plugin-studio/LightboxArticle/Surface](../../../../packages/plugins/plugin-studio/src/containers/LightboxArticle/LightboxArticle.tsx) | app-framework |  | gallery |
| [plugin-studio/LightboxArticle/Card](../../../../packages/plugins/plugin-studio/src/containers/LightboxArticle/LightboxArticle.tsx) | react-ui |  | gallery |
| [plugin-studio/MediaArtifactArticle/VariantGallery](../../../../packages/plugins/plugin-studio/src/containers/MediaArtifactArticle/MediaArtifactArticle.tsx) | own | Masonry (masonry), Card | form |
| [plugin-studio/MediaArtifactArticle/FormFieldRow](../../../../packages/plugins/plugin-studio/src/containers/MediaArtifactArticle/MediaArtifactArticle.tsx) | react-ui-form |  | form |
| [plugin-studio/MediaArtifactArticle/RefField](../../../../packages/plugins/plugin-studio/src/containers/MediaArtifactArticle/MediaArtifactArticle.tsx) | react-ui-form |  | form |
| [plugin-studio/MediaArtifactArticle/TextField](../../../../packages/plugins/plugin-studio/src/containers/MediaArtifactArticle/MediaArtifactArticle.tsx) | react-ui-form |  | form |
| [plugin-studio/MediaArtifactArticle/Form](../../../../packages/plugins/plugin-studio/src/containers/MediaArtifactArticle/MediaArtifactArticle.tsx) | react-ui-form |  | form |
| [plugin-studio/MediaArtifactArticle/Surface](../../../../packages/plugins/plugin-studio/src/containers/MediaArtifactArticle/MediaArtifactArticle.tsx) | app-framework |  | form |
| [plugin-studio/MediaArtifactArticle/ComboboxField](../../../../packages/plugins/plugin-studio/src/containers/MediaArtifactArticle/MediaArtifactArticle.tsx) | react-ui-form |  | form |
| [plugin-studio/StoryboardArticle/MediaArtifactForm](../../../../packages/plugins/plugin-studio/src/containers/StoryboardArticle/StoryboardArticle.tsx) | own | Form (form) | master-detail |
| [plugin-studio/StoryboardArticle/FramePreview](../../../../packages/plugins/plugin-studio/src/containers/StoryboardArticle/StoryboardArticle.tsx) | own |  | master-detail |
| [plugin-studio/StoryboardArticle/MediaArtifactVariants](../../../../packages/plugins/plugin-studio/src/containers/StoryboardArticle/StoryboardArticle.tsx) | own | Surface, Masonry (masonry), Card | master-detail |
| [plugin-studio/StoryboardArticle/FrameStack](../../../../packages/plugins/plugin-studio/src/containers/StoryboardArticle/StoryboardArticle.tsx) | own | OrderedList (list) | master-detail |
| [plugin-studio/StoryboardArticle/StoryboardPlayer](../../../../packages/plugins/plugin-studio/src/containers/StoryboardArticle/StoryboardArticle.tsx) | own |  | master-detail |
| [plugin-studio/StoryboardArticle/Splitter](../../../../packages/plugins/plugin-studio/src/containers/StoryboardArticle/StoryboardArticle.tsx) | react-ui |  | master-detail |

## plugin-support

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-support/DiscordPanel/-](../../../../packages/plugins/plugin-support/src/containers/DiscordPanel/DiscordPanel.tsx) |  |  | master-detail |
| [plugin-support/FeedbackPanel/FeedbackForm](../../../../packages/plugins/plugin-support/src/containers/FeedbackPanel/FeedbackPanel.tsx) | own | Form (form) | form |
| [plugin-support/FeedbackPanel/Form](../../../../packages/plugins/plugin-support/src/containers/FeedbackPanel/FeedbackPanel.tsx) | react-ui-form |  | form |
| [plugin-support/GuidedTourContainer/GuidedTour](../../../../packages/plugins/plugin-support/src/containers/GuidedTourContainer/GuidedTourContainer.tsx) | own |  | widget |
| [plugin-support/HelpMenu/StatusBar](../../../../packages/plugins/plugin-support/src/containers/HelpMenu/HelpMenu.tsx) | plugin-status-bar |  | chrome |
| [plugin-support/ShortcutsDialogContent/ShortcutsList](../../../../packages/plugins/plugin-support/src/containers/ShortcutsDialogContent/ShortcutsDialogContent.tsx) | own |  | dialog |
| [plugin-support/ShortcutsDialogContent/Dialog](../../../../packages/plugins/plugin-support/src/containers/ShortcutsDialogContent/ShortcutsDialogContent.tsx) | react-ui |  | dialog |
| [plugin-support/ShortcutsHints/-](../../../../packages/plugins/plugin-support/src/containers/ShortcutsHints/ShortcutsHints.tsx) |  |  | chrome |
| [plugin-support/ShortcutsList/-](../../../../packages/plugins/plugin-support/src/containers/ShortcutsList/ShortcutsList.tsx) |  |  | chrome |
| [plugin-support/SupportArticle/-](../../../../packages/plugins/plugin-support/src/containers/SupportArticle/SupportArticle.tsx) |  |  | form |
| [plugin-support/SupportCompanion/Carousel](../../../../packages/plugins/plugin-support/src/containers/SupportCompanion/SupportCompanion.tsx) | react-ui |  | detail |
| [plugin-support/SupportCompanion/MarkdownView](../../../../packages/plugins/plugin-support/src/containers/SupportCompanion/SupportCompanion.tsx) | react-ui-markdown |  | detail |
| [plugin-support/SupportHomeCompanion/Carousel](../../../../packages/plugins/plugin-support/src/containers/SupportHomeCompanion/SupportHomeCompanion.tsx) | react-ui |  | detail |
| [plugin-support/SupportSettings/Form](../../../../packages/plugins/plugin-support/src/containers/SupportSettings/SupportSettings.tsx) | react-ui-form |  | settings |

## plugin-table

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-table/TableArticle/Table](../../../../packages/plugins/plugin-table/src/containers/TableArticle/TableArticle.tsx) | react-ui-table |  | list |
| [plugin-table/TableCard/Card](../../../../packages/plugins/plugin-table/src/containers/TableCard/TableCard.tsx) | react-ui |  | card |
| [plugin-table/TableCard/Table](../../../../packages/plugins/plugin-table/src/containers/TableCard/TableCard.tsx) | react-ui-table |  | card |

## plugin-tasks

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-tasks/JournalArticle/Journal](../../../../packages/plugins/plugin-tasks/src/containers/JournalArticle/JournalArticle.tsx) | own | Editor (editor), EditorMenuProvider (editor) | master-detail |
| [plugin-tasks/JournalArticle/Calendar](../../../../packages/plugins/plugin-tasks/src/containers/JournalArticle/JournalArticle.tsx) | react-ui-calendar |  | master-detail |
| [plugin-tasks/OutlineArticle/Outline](../../../../packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx) | own | Editor (editor), EditorMenuProvider (editor) | master-detail |
| [plugin-tasks/OutlineArticle/Form](../../../../packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx) | react-ui-form |  | master-detail |
| [plugin-tasks/OutlineCard/Outline](../../../../packages/plugins/plugin-tasks/src/containers/OutlineCard/OutlineCard.tsx) | own | Editor (editor), EditorMenuProvider (editor) | card |
| [plugin-tasks/OutlineCard/Card](../../../../packages/plugins/plugin-tasks/src/containers/OutlineCard/OutlineCard.tsx) | react-ui |  | card |
| [plugin-tasks/QuickEntryDialog/Dialog](../../../../packages/plugins/plugin-tasks/src/containers/QuickEntryDialog/QuickEntryDialog.tsx) | react-ui |  | dialog |
| [plugin-tasks/QuickEntryDialog/Form](../../../../packages/plugins/plugin-tasks/src/containers/QuickEntryDialog/QuickEntryDialog.tsx) | react-ui-form |  | dialog |
| [plugin-tasks/RemoteSessionCard/Card](../../../../packages/plugins/plugin-tasks/src/containers/RemoteSessionCard/RemoteSessionCard.tsx) | react-ui |  | card |
| [plugin-tasks/TaskArticle/Form](../../../../packages/plugins/plugin-tasks/src/containers/TaskArticle/TaskArticle.tsx) | react-ui-form |  | detail |
| [plugin-tasks/TaskArticle/TaskTags](../../../../packages/plugins/plugin-tasks/src/containers/TaskArticle/TaskArticle.tsx) | react-ui-task |  | detail |
| [plugin-tasks/TaskArticle/TaskProperties](../../../../packages/plugins/plugin-tasks/src/containers/TaskArticle/TaskArticle.tsx) | react-ui-task |  | detail |
| [plugin-tasks/TaskArticle/TaskQuestion](../../../../packages/plugins/plugin-tasks/src/containers/TaskArticle/TaskArticle.tsx) | react-ui-task |  | detail |
| [plugin-tasks/TaskArticle/TaskHistory](../../../../packages/plugins/plugin-tasks/src/containers/TaskArticle/TaskArticle.tsx) | react-ui-task |  | detail |
| [plugin-tasks/TaskArticle/CardMasonry](../../../../packages/plugins/plugin-tasks/src/containers/TaskArticle/TaskArticle.tsx) | plugin-space |  | detail |
| [plugin-tasks/TaskRow/TaskList](../../../../packages/plugins/plugin-tasks/src/containers/TaskRow/TaskRow.tsx) | react-ui-task |  | chrome |
| [plugin-tasks/TaskSetArticle/QueryEditor](../../../../packages/plugins/plugin-tasks/src/containers/TaskSetArticle/TaskSetArticle.tsx) | react-ui-query |  | list |
| [plugin-tasks/TaskSetArticle/TaskList](../../../../packages/plugins/plugin-tasks/src/containers/TaskSetArticle/TaskSetArticle.tsx) | react-ui-task |  | list |

## plugin-terra

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-terra/TerraArticle/TerraMap](../../../../packages/plugins/plugin-terra/src/containers/TerraArticle/TerraArticle.tsx) | own |  | tabs |
| [plugin-terra/TerraArticle/TerraForm](../../../../packages/plugins/plugin-terra/src/containers/TerraArticle/TerraArticle.tsx) | own | Form (form) | tabs |
| [plugin-terra/TerraArticle/TelemetryPanel](../../../../packages/plugins/plugin-terra/src/containers/TerraArticle/TerraArticle.tsx) | own | Listbox (list) | tabs |
| [plugin-terra/TerraArticle/Tabs](../../../../packages/plugins/plugin-terra/src/containers/TerraArticle/TerraArticle.tsx) | react-ui |  | tabs |

## plugin-thread

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-thread/ChannelArticle/MessageThread](../../../../packages/plugins/plugin-thread/src/containers/ChannelArticle/ChannelArticle.tsx) | own | Thread (thread), Card, Surface | chat |
| [plugin-thread/ChannelArticle/Surface](../../../../packages/plugins/plugin-thread/src/containers/ChannelArticle/ChannelArticle.tsx) | app-framework |  | chat |
| [plugin-thread/ChannelCreatePanel/Form](../../../../packages/plugins/plugin-thread/src/containers/ChannelCreatePanel/ChannelCreatePanel.tsx) | react-ui-form |  | form |
| [plugin-thread/ThreadArticle/MessageThread](../../../../packages/plugins/plugin-thread/src/containers/ThreadArticle/ThreadArticle.tsx) | own | Thread (thread), Card, Surface | chat |

## plugin-tldraw

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-tldraw/TldrawArticle/-](../../../../packages/plugins/plugin-tldraw/src/containers/TldrawArticle/TldrawArticle.tsx) |  |  | widget |
| [plugin-tldraw/TldrawCard/Card](../../../../packages/plugins/plugin-tldraw/src/containers/TldrawCard/TldrawCard.tsx) | react-ui |  | card |

## plugin-transcription

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-transcription/TranscriptionArticle/Transcription](../../../../packages/plugins/plugin-transcription/src/containers/TranscriptionArticle/TranscriptionArticle.tsx) | react-ui-transcription |  | widget |

## plugin-trip

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-trip/BookingSearch/OfferStack](../../../../packages/plugins/plugin-trip/src/containers/BookingSearch/BookingSearch.tsx) | own | Mosaic (mosaic), Card | form |
| [plugin-trip/BookingSearch/Form](../../../../packages/plugins/plugin-trip/src/containers/BookingSearch/BookingSearch.tsx) | react-ui-form |  | form |
| [plugin-trip/SegmentArticle/BookingSearch](../../../../packages/plugins/plugin-trip/src/containers/SegmentArticle/SegmentArticle.tsx) | own | Form (form), Mosaic (mosaic), Card | form |
| [plugin-trip/SegmentArticle/Form](../../../../packages/plugins/plugin-trip/src/containers/SegmentArticle/SegmentArticle.tsx) | react-ui-form |  | form |
| [plugin-trip/TripArticle/SegmentStack](../../../../packages/plugins/plugin-trip/src/containers/TripArticle/TripArticle.tsx) | own | Mosaic (mosaic) | master-detail |
| [plugin-trip/TripArticle/Calendar](../../../../packages/plugins/plugin-trip/src/containers/TripArticle/TripArticle.tsx) | react-ui-calendar |  | master-detail |
| [plugin-trip/TripArticle/Surface](../../../../packages/plugins/plugin-trip/src/containers/TripArticle/TripArticle.tsx) | app-framework |  | master-detail |

## plugin-video

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-video/SummarySection/Pending](../../../../packages/plugins/plugin-video/src/containers/SummarySection/SummarySection.tsx) | own |  | detail |
| [plugin-video/SummarySection/Summary](../../../../packages/plugins/plugin-video/src/containers/SummarySection/SummarySection.tsx) | own | Editor (editor) | detail |
| [plugin-video/TranscriptSection/Pending](../../../../packages/plugins/plugin-video/src/containers/TranscriptSection/TranscriptSection.tsx) | own |  | detail |
| [plugin-video/TranscriptSection/Transcript](../../../../packages/plugins/plugin-video/src/containers/TranscriptSection/TranscriptSection.tsx) | own | Editor (editor) | detail |
| [plugin-video/VideoArticle/Surface](../../../../packages/plugins/plugin-video/src/containers/VideoArticle/VideoArticle.tsx) | app-framework |  | tabs |
| [plugin-video/VideoArticle/Tabs](../../../../packages/plugins/plugin-video/src/containers/VideoArticle/VideoArticle.tsx) | react-ui |  | tabs |
| [plugin-video/VideoSection/VideoPlayer](../../../../packages/plugins/plugin-video/src/containers/VideoSection/VideoSection.tsx) | own |  | widget |

## plugin-voxel

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-voxel/VoxelArticle/VoxelToolbar](../../../../packages/plugins/plugin-voxel/src/containers/VoxelArticle/VoxelArticle.tsx) | own | HuePicker (pickers) | widget |
| [plugin-voxel/VoxelArticle/VoxelEditor](../../../../packages/plugins/plugin-voxel/src/containers/VoxelArticle/VoxelArticle.tsx) | own | OrbitControls (@react-three/drei), GizmoHelper (@react-three/drei), GizmoViewport (@react-three/drei), Canvas (@react-three/fiber) | widget |
| [plugin-voxel/VoxelCard/VoxelEditor](../../../../packages/plugins/plugin-voxel/src/containers/VoxelCard/VoxelCard.tsx) | own | OrbitControls (@react-three/drei), GizmoHelper (@react-three/drei), GizmoViewport (@react-three/drei), Canvas (@react-three/fiber) | card |
| [plugin-voxel/VoxelCard/Card](../../../../packages/plugins/plugin-voxel/src/containers/VoxelCard/VoxelCard.tsx) | react-ui |  | card |

## plugin-zen

| Path | From | Built on | Shape |
| --- | --- | --- | --- |
| [plugin-zen/ZenArticle/Mixer](../../../../packages/plugins/plugin-zen/src/containers/ZenArticle/ZenArticle.tsx) | own | Splitter, OrderedList (list), Form (form), SelectField (form) | widget |
| [plugin-zen/ZenArticle/Oscilloscope](../../../../packages/plugins/plugin-zen/src/containers/ZenArticle/ZenArticle.tsx) | react-ui-audio |  | widget |
