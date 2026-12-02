import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_BASE_URL } from '@app/shared/api';
import { ProviderSettingsRequest, ProviderSettingsResponse } from '@app/shared/types';

@Injectable({ providedIn: 'root' })
export class ProviderSettingsService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  /** The logged-in Provider's own business details; the backend takes the Provider from the login. */
  create(payload: ProviderSettingsRequest) {
    return this.http.post<ProviderSettingsResponse>(`${this.apiBaseUrl}/provider-settings`, payload);
  }

  update(payload: ProviderSettingsRequest) {
    return this.http.put<ProviderSettingsResponse>(`${this.apiBaseUrl}/provider-settings`, payload);
  }

  get() {
    return this.http.get<ProviderSettingsResponse>(`${this.apiBaseUrl}/provider-settings`);
  }
}
