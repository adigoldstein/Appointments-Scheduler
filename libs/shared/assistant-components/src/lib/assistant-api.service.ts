import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '@app/shared/api';
import type {
  AssistantConfirmResult,
  AssistantDiscardResult,
  AssistantFeedbackRequest,
  AssistantFeedbackResult,
  AssistantMessagesRequest,
  AssistantReply,
} from '@app/shared/types';

/** `/assistant/*`: the logged-in Client's chat. The user comes from the token, so no call takes an id. */
@Injectable({ providedIn: 'root' })
export class AssistantApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  sendMessages(payload: AssistantMessagesRequest): Observable<AssistantReply> {
    return this.http.post<AssistantReply>(`${this.apiBaseUrl}/assistant/messages`, payload);
  }

  confirmAction(actionId: string): Observable<AssistantConfirmResult> {
    return this.http.post<AssistantConfirmResult>(`${this.apiBaseUrl}/assistant/actions/${actionId}/confirm`, null);
  }

  discardAction(actionId: string): Observable<AssistantDiscardResult> {
    return this.http.post<AssistantDiscardResult>(`${this.apiBaseUrl}/assistant/actions/${actionId}/discard`, null);
  }

  /** Rates the reply of request `requestId`. Sending it again replaces the earlier rating. */
  saveFeedback(requestId: string, body: AssistantFeedbackRequest): Observable<AssistantFeedbackResult> {
    return this.http.put<AssistantFeedbackResult>(`${this.apiBaseUrl}/assistant/feedback/${requestId}`, body);
  }
}
