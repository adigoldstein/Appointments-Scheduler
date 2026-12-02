# Every role works on its own data

Decided 2026-12-02.

- A Provider works only on their own data, and a Client only on their own. Nothing is picked from a context bar, and no `providerId` or `clientId` is sent to name a target. The Provider is always the logged-in user.
- An Admin has no schedule access: the Admin area is Provider management only (list, create, edit details, deactivate or reactivate). Schedule, free times, appointments, recurring rules, meeting types, settings, a Provider's Clients and notifications are Provider (or Client) only; an Admin gets 403.
- The actor concept stays: every write records who did it (`created_by`, the event `actorId`), and notifications still use the actor to choose the recipient.
