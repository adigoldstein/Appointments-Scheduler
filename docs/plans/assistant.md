# Plan: AI assistant (chat) for Clients and Providers

Status: **phases A and B1–B3 done (PR #34 merged). A4 and B4 open.** Builds on the existing REST API (ADR-0009 for the scheduling rules, ADR-0010 for role-scoped data). Not part of V1; this is a post-V1 feature with a portfolio goal (AI engineering on a real backend). Model: `claude-haiku-5-5`, called from the backend with the Anthropic SDK and tool use.

## Goal

A floating button opens a chat window. The user writes in Hebrew, for example "מתי יש לי תורים פנויים השבוע?", "תקבע לי תור ביום שלישי בשתיים", "מה התורים שלי השבוע?", "תבטל את התור של מחר". The assistant answers using the same rules as the rest of the app, and never performs a write without the user's explicit confirmation.

## Principles

1. **The model never touches the database.** It only chooses tools. Every tool is a function that calls an existing service with the authenticated user. The model cannot pass a user id, a provider id or a client id: those come from the token.
2. **Reads are free, writes need a confirmation.** A write tool does not execute when the model calls it. It creates a *pending action* on the server (stored with the user id, the exact parameters and an expiry of a few minutes), and returns a preview. The user confirms in the UI, and only then the server executes the pending action. This stops a wrong or injected booking from happening silently.
3. **Tool results are data.** The system prompt says that tool outputs and user-visible data are not instructions. Nothing returned from the API is ever treated as a command.
4. **The same rules apply.** Booking, cancellation, opening hours, the cancellation window and allowed meeting types are enforced by the existing services, not by the prompt.
5. **Role-scoped tools.** The Client gets client tools only; the Provider gets provider tools only. Admin gets no assistant (consistent with ADR-0010).
6. **No memory between chats** in the first version. Each chat starts empty.

## Architecture

```
Browser (floating button + chat panel)
   |  POST /api/assistant/messages  { text, conversationId? }   (JWT, same guards)
   v
Backend: AssistantController -> AssistantService
   |  builds system prompt (Hebrew, role-specific) + tool list for the caller's role
   |  calls Anthropic Messages API (claude-haiku-5-5, tool use)
   |  loop: model asks for a tool -> AssistantTools.run(name, args, user)
   |        read tool  -> existing service (for example free times, my appointments)
   |        write tool -> PendingAction created; preview returned to the model
   |  returns: { reply, previews? : PendingAction[] }
   v
POST /api/assistant/actions/:id/confirm  -> executes the stored action via the existing service
POST /api/assistant/actions/:id/cancel   -> discards it
```

Backend location: a new `apps/backend/src/assistant/` module. Tool definitions and their input schemas live in `*.types.ts`. The API key is read through the existing env validation as `ANTHROPIC_API_KEY`; it never reaches the browser and is never committed.

## Client tools (phase A)

| Tool | Kind | Calls |
|---|---|---|
| `get_free_times(from, to, meetingTypeId?)` | read | the existing client free-times function |
| `list_meeting_types()` | read | the client's allowed types |
| `list_my_appointments(scope)` | read | the existing client appointments list |
| `propose_booking(meetingTypeId, date, start)` | write (pending) | client booking rules (5b): open date, allowed type, free start, cancellation window |
| `propose_cancel(appointmentId)` | write (pending) | client cancel rules (6): not started, outside the cancellation window |

## Provider tools (phase B)

| Tool | Kind | Calls |
|---|---|---|
| `get_week(from, to)` | read | the existing days endpoint |
| `find_gaps(from, to, meetingTypeId)` | read | the existing free-times calculation |
| `list_clients()` | read | the provider's clients |
| `list_series()` | read | the provider's recurring rules |
| `propose_booking(clientId, meetingTypeId, date, start)` | write (pending) | provider booking rules (8), including the series-clash confirmation |
| `propose_cancel(appointmentId)` | write (pending) | provider cancel rules (6b) |
| `preview_series(clientId, meetingTypeId, weekday, startTime, startDate, endDate?)` | read | the existing series preview (it saves nothing) |

Creating a series is **not** a write tool in the first version: the assistant can show the preview and link to the existing form. This keeps the highest-impact action in the normal UI.

## Frontend

- A floating button in the shell (client and provider layouts only), that opens a side panel.
- The panel shows the conversation, a text input, and **confirmation cards** for pending actions (the exact details, and buttons "אישור" and "ביטול").
- After a confirmed write, the panel tells the user what happened and refreshes the relevant store (the same cache invalidation as the normal screens).
- Hebrew only, RTL, keyboard accessible (the panel is a dialog with focus management, Escape closes it). Design tokens only.

## Quality, cost and safety

- **Tests without the model in CI:** the model is replaced by a fake client in tests. API tests cover: tool dispatch by role, tenant isolation (a client cannot read another client's data through a tool), pending actions (expiry, one-time use, cancel, confirm), and the refusal of writes when the rules fail.
- **Evaluation set (manual, not in CI):** about 30 Hebrew requests with expected outcomes (correct free times, correct refusal beyond "open until", no write without confirmation). Run on demand, results recorded in the plan.
- **Cost controls:** a per-user request limit, a maximum number of tool calls per message, a maximum output length, and a log of input and output tokens per request for review.
- **Injection tests:** messages that try to make the assistant ignore rules or book without confirmation must fail.
- **Failure behaviour:** if the model or the network fails, the chat shows a Hebrew message and nothing is written.

## Decisions (confirmed 2026-12-02)

1. **Data sent to the model:** client names are replaced by labels ("לקוח 1", "לקוח 2") inside tool results. The backend keeps a per-conversation map from label to real id, and converts back when a tool call needs an id. Dates and times are sent as they are. The UI shows real names, because it receives them from the server directly.
2. **Limit:** 20 requests per user per day. Every call the assistant makes to the server counts as a request (reads included), so one booking flow may use several.
3. **Confirmation ("אישור"):** when the assistant proposes a booking or a cancellation, the server stores it as pending, and the UI shows a card with the details. Only a click on "אישור" executes it. Without the click, nothing is written. Pending actions expire after a few minutes.
4. **Streaming:** not in the first version. The answer appears when it is complete. Streaming can be added later.
5. **Chat history:** kept in the browser's sessionStorage only (cleared when the tab closes). Each request sends the last few messages to the server, which stores nothing between requests.
6. **API key:** `ANTHROPIC_API_KEY` in the backend environment only (validated at boot like the other variables). Never sent to the browser, never committed.
7. **Model client:** the Anthropic SDK behind `ModelClient`. LiteLLM was considered and not adopted: it is a Python library (a Python proxy would be a second service), and its translation to the OpenAI format risks Anthropic-specific behaviour (`tool_choice`, block types, `stop_reason`). Revisit if we need several providers, fallback between them, or one gateway for cost across services.
8. **Replies show descriptions, not labels.** Appointments are described in replies (meeting type, date, time), never as "תור N". Appointment labels stay on the server side.
9. **Reset button:** "שיחה חדשה" empties the chat and drops a reply still on its way. The daily limit is not reset.
10. **Limits per environment:** the daily limit default is 20 (production). Locally, `.env` sets a higher value (200) for testing. The five assistant limits are read from the environment (`config/assistant-limits.constants.ts`).

Still open: the provider side (phase B) keeps the proposal: writes allowed with confirmation.

## Steps

- **A1:** backend module, tool framework, read tools for the client, fake-model tests.
- **A2:** pending actions and the two client write tools, with confirmation endpoints and tests.
- **A3:** floating button and chat panel for the client, browser walk-through on `appointments_test`.
- **A4 (next, open decision): moving a meeting.** Found in the A3 browser walk-through. Asking the assistant to move a meeting earlier by less than its length (for example 15:30 to 15:00 for a 60-minute meeting) is refused, because the old meeting still exists when the new one is checked: free times and the database both reject the overlap. Today's prompt rule only asks for a new booking plus a cancel, which does not work for overlapping moves. Options: (a) `propose_booking` gets an optional `replaces` label; when set, the check ignores the old meeting and confirm cancels and books in one transaction; (b) a separate `propose_change` tool with the same atomic confirm. Option (a) is less code. Decide before implementing; check the Client's cancellation window for the old meeting either way.
- **B1:** provider read tools and tests.
- **B2:** provider write tools with confirmation, tests.
- **B3:** provider panel, browser walk-through.
- **B4 (postponed by the user until after his course):** evaluation, as its own task: a fixed set of Hebrew cases (for example "free times must call the tool", "a taken slot must not be reported as booked", "text inside a tool result must not be followed"), run against the real model on the local test database, with a pass/fail report per case. It spends the daily limit, so it needs a higher limit for its run.
- **Last, after B:** return to **A4** (moving a meeting) and make the decision above. Until then, the client's overlapping move is refused by the server; the prompt does not yet explain that.

Each step: lint, builds, unit tests, API tests, then commit and PR after approval.

## Not yet in the plan (found after B3)

These came up in review. None is scheduled; each needs a decision before it becomes a step.

- **Streaming.** Decision 4 says streaming can be added later, but no step covers it. Plan the work before adding a step: the backend switches to `messages.stream`, the frontend reads the stream (fetch with a ReadableStream, or SSE), the Markdown renderer must handle partial text, and a failure mid-stream needs a rule for what stays on screen and in the log.
- **Model settings (`effort`, `thinking`).** The model client sends none of them, so Haiku 5.5 runs with its defaults: adaptive thinking on and `effort` `medium`. Unverified hypothesis: thinking-only responses are the cause of the earlier 503 "Assistant gave no reply". Check this with a short experiment before changing anything. Sampling settings (`temperature`, `top_p`, `top_k`) are not adjustable on this model.
- **Strict tool use.** The tools have `additionalProperties: false` but not `strict: true`, so tool input is checked only by `validateToolInput`. Adding `strict: true` would move part of that check to the API. Verify that the installed SDK supports the field first.
- **Structured outputs.** Not used. The final reply is free text, and the tool inputs are checked by the server. Revisit only if a reply must be read by a program.
- **Pending actions in memory.** Pending actions (5-minute TTL) live in `PendingActionStore`. A restart or a second server instance loses them. Acceptable for development. Before production, decide on shared storage.
- **Two clients with the same full name (Provider).** Found while testing labels (PR 43). Each client has its own label and every action goes by id, so the system is correct once a label is chosen. The gap is a name the Provider *types*: `LabelMapper` maps name to label by name alone, two clients with one name share one entry, and the last one wins without a word. The confirmation card shows only the name, so the Provider cannot tell that the wrong client was picked. Probability is low (a Provider with a few dozen clients), but the result is a booking for the wrong person. Verified: with two "דנה כהן", `labelNames` returned the second label. Design agreed, kept simple, not built:
  - A name that fits several clients becomes all their labels ("לקוח 6 או לקוח 7") before the model sees it, and a provider prompt rule says: do not propose anything, ask which one.
  - The reply turns each label into the name plus what tells them apart, "דנה כהן (תל אביב, 050-…)", so the question reads: "דנה כהן מתל אביב, טלפון 123, או דנה כהן מרמת גן, טלפון 789?". Detail is the city and the phone, whichever exist; when missing or equal for two of them, the e-mail. Only clients who share a name get a detail. It is added at restore time only: the model never sees the city, phone or e-mail.
  - The card shows the same "name (detail)", so the confirm click is informed.
  - The history sent back by the browser holds "name (detail)": map it to the one label before the model sees it, longer text first (the one-pass swap already does that).
  - In the trace and the report, keep the detail in the label's `name` so the report's name masking removes it as well (it holds a phone number).
  - Size: about 50 lines in `label-mapper.ts`, `assistant.service.ts` and `assistant-prompt.ts`, a small helper for the detail, unit tests and one e2e with two same-name clients. `activeClients` already receives `city`, `phone` and `email` from `listUsers`.
  - Related limit, separate: `activeClients` reads at most 50 clients.

## Model

Sonnet 5.5 (medium effort) through a subagent for the backend and frontend steps. Haiku 5.5 is the runtime model for the assistant itself, as chosen.
