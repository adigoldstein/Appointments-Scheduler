/** How many of the last chat messages the browser sends with one request (the server stores nothing between requests). */
export const ASSISTANT_MAX_MESSAGES = 12;

/** The longest text of one chat message, in characters. */
export const ASSISTANT_MAX_TEXT_LENGTH = 2000;

/** One chat message as the browser sends it. */
export interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

/** `POST /assistant/messages` body. The last message must be from the user. Backend: `AssistantMessagesDto implements AssistantMessagesRequest`. */
export interface AssistantMessagesRequest {
  messages: AssistantTurn[];
}

/** `POST /assistant/messages` response: the assistant's final text. */
export interface AssistantReply {
  reply: string;
}
