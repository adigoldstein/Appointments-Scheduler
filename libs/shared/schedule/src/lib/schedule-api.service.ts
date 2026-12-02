import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, Subject, tap } from 'rxjs';
import { API_BASE_URL } from '@app/shared/api';
import {
  ClientAppointmentsScope,
  ClientCreateAppointmentRequest,
  ClientMeetingType,
  ClientMeetingTypeOption,
  DayFreeTimes,
  CreateAppointmentRequest,
  CreateExtraWindowRequest,
  CreateRecurringAppointmentRequest,
  CreateRecurringAppointmentResponse,
  CreateMeetingTypeRequest,
  ExtraWindow,
  MarkAllReadResponse,
  MeetingType,
  NotificationsPage,
  OpeningPreviewResponse,
  OpeningResponse,
  RecurringAppointment,
  RecurringPreviewResponse,
  RecurringRemovalPreviewResponse,
  RemoveRecurringResponse,
  ReplaceClientMeetingTypesRequest,
  ReplaceWeeklyWindowsRequest,
  ScheduleAppointment,
  ScheduleDay,
  ScheduleSettingsResponse,
  UpdateAppointmentRequest,
  UpdateMeetingTypeRequest,
  UpdateScheduleSettingsRequest,
} from '@app/shared/types';

/**
 * `/schedule/*` (ADR-0009). Every call takes the Provider it works on: `null` for a Provider's own
 * schedule, the selected Provider's id when an Admin acts for them (`providerIdForRequest()`).
 */
@Injectable({ providedIn: 'root' })
export class ScheduleApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly scheduleChanged = new Subject<void>();

  /**
   * Emits after every successful change made through this service, so cached schedule data can
   * be dropped. Every new mutating method must pipe through `announceChange()`.
   */
  readonly scheduleChanged$ = this.scheduleChanged.asObservable();

  getSettings(providerId: string | null): Observable<ScheduleSettingsResponse> {
    return this.http.get<ScheduleSettingsResponse>(this.url('settings'), {
      params: targetParams(providerId),
    });
  }

  updateSettings(
    payload: UpdateScheduleSettingsRequest,
    providerId: string | null,
  ): Observable<ScheduleSettingsResponse> {
    return this.http
      .put<ScheduleSettingsResponse>(this.url('settings'), payload, {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  createMeetingType(
    payload: CreateMeetingTypeRequest,
    providerId: string | null,
  ): Observable<MeetingType> {
    return this.http
      .post<MeetingType>(this.url('meeting-types'), payload, { params: targetParams(providerId) })
      .pipe(this.announceChange());
  }

  updateMeetingType(
    meetingTypeId: string,
    changes: UpdateMeetingTypeRequest,
    providerId: string | null,
  ): Observable<MeetingType> {
    return this.http
      .patch<MeetingType>(this.url(`meeting-types/${meetingTypeId}`), changes, {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  deleteMeetingType(meetingTypeId: string, providerId: string | null): Observable<void> {
    return this.http
      .delete<void>(this.url(`meeting-types/${meetingTypeId}`), {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  replaceWeeklyWindows(
    payload: ReplaceWeeklyWindowsRequest,
    providerId: string | null,
  ): Observable<ScheduleSettingsResponse> {
    return this.http
      .put<ScheduleSettingsResponse>(this.url('weekly-windows'), payload, {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  /** The Provider's active types, each with whether this Client may book it. */
  getClientMeetingTypes(clientId: string, providerId: string | null): Observable<ClientMeetingTypeOption[]> {
    return this.http.get<ClientMeetingTypeOption[]>(this.url(`clients/${clientId}/meeting-types`), {
      params: targetParams(providerId),
    });
  }

  /** Replaces the Client's whole allowed set; answers with the list as it is after the change. */
  replaceClientMeetingTypes(
    clientId: string,
    payload: ReplaceClientMeetingTypesRequest,
    providerId: string | null,
  ): Observable<ClientMeetingTypeOption[]> {
    return this.http
      .put<ClientMeetingTypeOption[]>(this.url(`clients/${clientId}/meeting-types`), payload, {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  /** The Provider's days (weekly view): windows, booked appointments, open or not. Both dates included. */
  getDays(from: string, to: string, providerId: string | null): Observable<ScheduleDay[]> {
    return this.http.get<ScheduleDay[]>(this.url('days'), {
      params: targetParams(providerId).set('from', from).set('to', to),
    });
  }

  getOpening(providerId: string | null): Observable<OpeningResponse> {
    return this.http.get<OpeningResponse>(this.url('opening'), { params: targetParams(providerId) });
  }

  /** What opening up to `until` would do; nothing is saved. */
  previewOpening(until: string, providerId: string | null): Observable<OpeningPreviewResponse> {
    return this.http.post<OpeningPreviewResponse>(this.url('opening/preview'), { until }, {
      params: targetParams(providerId),
    });
  }

  /** Moves "open until" forward to `until`. */
  openPeriod(until: string, providerId: string | null): Observable<OpeningResponse> {
    return this.http
      .post<OpeningResponse>(this.url('opening'), { until }, { params: targetParams(providerId) })
      .pipe(this.announceChange());
  }

  createExtraWindow(payload: CreateExtraWindowRequest, providerId: string | null): Observable<ExtraWindow> {
    return this.http
      .post<ExtraWindow>(this.url('extra-windows'), payload, { params: targetParams(providerId) })
      .pipe(this.announceChange());
  }

  deleteExtraWindow(extraWindowId: string, providerId: string | null): Observable<void> {
    return this.http
      .delete<void>(this.url('extra-windows/' + extraWindowId), { params: targetParams(providerId) })
      .pipe(this.announceChange());
  }

  // --- recurring rules and cancellations (step 6) ---

  listRecurring(providerId: string | null): Observable<RecurringAppointment[]> {
    return this.http.get<RecurringAppointment[]>(this.url('recurring-appointments'), {
      params: targetParams(providerId),
    });
  }

  /** What saving the rule would do, date by date; nothing is saved. */
  previewRecurring(
    payload: CreateRecurringAppointmentRequest,
    providerId: string | null,
  ): Observable<RecurringPreviewResponse> {
    return this.http.post<RecurringPreviewResponse>(this.url('recurring-appointments/preview'), payload, {
      params: targetParams(providerId),
    });
  }

  createRecurring(
    payload: CreateRecurringAppointmentRequest,
    providerId: string | null,
  ): Observable<CreateRecurringAppointmentResponse> {
    return this.http
      .post<CreateRecurringAppointmentResponse>(this.url('recurring-appointments'), payload, {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  /** The future appointments that deleting the rule would cancel; nothing is changed. */
  getRecurringRemovalPreview(
    ruleId: string,
    providerId: string | null,
  ): Observable<RecurringRemovalPreviewResponse> {
    return this.http.get<RecurringRemovalPreviewResponse>(
      this.url(`recurring-appointments/${ruleId}/removal-preview`),
      { params: targetParams(providerId) },
    );
  }

  /** Deletes the rule and cancels its future appointments; past ones stay. */
  deleteRecurring(ruleId: string, providerId: string | null): Observable<RemoveRecurringResponse> {
    return this.http
      .delete<RemoveRecurringResponse>(this.url(`recurring-appointments/${ruleId}`), {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  /**
   * The Provider books one meeting for a Client, also beyond "open until". A 409 with
   * `reason: 'series_clash'` lists the series dates it would take; send again with `confirm: true`.
   */
  createAppointment(
    payload: CreateAppointmentRequest,
    providerId: string | null,
  ): Observable<ScheduleAppointment> {
    return this.http
      .post<ScheduleAppointment>(this.url('appointments'), payload, { params: targetParams(providerId) })
      .pipe(this.announceChange());
  }

  /**
   * The Provider edits or moves one appointment (any of the Client, meeting type, date and start).
   * The server cancels the old row and books a new one, so the answer has a new id. Same 409 bodies
   * as `createAppointment`.
   */
  updateAppointment(
    appointmentId: string,
    payload: UpdateAppointmentRequest,
    providerId: string | null,
  ): Observable<ScheduleAppointment> {
    return this.http
      .patch<ScheduleAppointment>(this.url(`appointments/${appointmentId}`), payload, {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  /** The Provider cancels one appointment (it is kept, marked cancelled). */
  cancelAppointment(appointmentId: string, providerId: string | null): Observable<void> {
    return this.http
      .post<void>(this.url(`appointments/${appointmentId}/cancel`), null, {
        params: targetParams(providerId),
      })
      .pipe(this.announceChange());
  }

  // --- the logged-in Client's own calls (`/client/schedule/*`, Epic 5d) ---
  // The Provider and the Client come from the login, so none of these take an id.

  /** The meeting types this Client may book (allowed and active). */
  getOwnMeetingTypes(): Observable<ClientMeetingType[]> {
    return this.http.get<ClientMeetingType[]>(`${this.apiBaseUrl}/client/schedule/meeting-types`);
  }

  /** Open dates in the range, each with the free start times for one meeting type. */
  getOwnFreeTimes(from: string, to: string, meetingTypeId: string): Observable<DayFreeTimes[]> {
    return this.http.get<DayFreeTimes[]>(`${this.apiBaseUrl}/client/schedule/free-times`, {
      params: new HttpParams().set('from', from).set('to', to).set('meetingTypeId', meetingTypeId),
    });
  }

  /** The Client's own booked meetings: `upcoming` oldest first, `past` newest first. */
  getOwnAppointments(scope: ClientAppointmentsScope): Observable<ScheduleAppointment[]> {
    return this.http.get<ScheduleAppointment[]>(`${this.apiBaseUrl}/client/schedule/appointments`, {
      params: new HttpParams().set('scope', scope),
    });
  }

  /** The Client books ONE meeting on an open date. 409 bodies are `BookingConflictResponse`. */
  bookOwnAppointment(payload: ClientCreateAppointmentRequest): Observable<ScheduleAppointment> {
    return this.http
      .post<ScheduleAppointment>(`${this.apiBaseUrl}/client/schedule/appointments`, payload)
      .pipe(this.announceChange());
  }

  /** The Client cancels one of their own meetings. 409 `too_late` body is `CancelConflictResponse`. */
  cancelOwnAppointment(appointmentId: string): Observable<void> {
    return this.http
      .post<void>(`${this.apiBaseUrl}/client/schedule/appointments/${appointmentId}/cancel`, null)
      .pipe(this.announceChange());
  }

  // --- the logged-in user's own notifications (`/notifications/*`, Epic 7) ---
  // Not schedule changes, so they do not announce on `scheduleChanged$`.

  listNotifications(cursor?: string, limit?: number): Observable<NotificationsPage> {
    let params = new HttpParams();

    if (cursor) {
      params = params.set('cursor', cursor);
    }

    if (limit) {
      params = params.set('limit', limit);
    }

    return this.http.get<NotificationsPage>(`${this.apiBaseUrl}/notifications`, { params });
  }

  markNotificationRead(notificationId: string): Observable<void> {
    return this.http.post<void>(`${this.apiBaseUrl}/notifications/${notificationId}/read`, null);
  }

  markAllNotificationsRead(): Observable<MarkAllReadResponse> {
    return this.http.post<MarkAllReadResponse>(`${this.apiBaseUrl}/notifications/read-all`, null);
  }

  private url(path: string): string {
    return `${this.apiBaseUrl}/schedule/${path}`;
  }

  private announceChange<T>() {
    return tap<T>(() => this.scheduleChanged.next());
  }
}

function targetParams(providerId: string | null): HttpParams {
  return providerId ? new HttpParams().set('providerId', providerId) : new HttpParams();
}
