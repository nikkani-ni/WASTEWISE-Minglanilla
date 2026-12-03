# WASTEWISE database

SQLite is stored in `server/data/wastewise.db`; schema and additive migrations are defined in `server/db.js`.

```mermaid
erDiagram
  USERS ||--o{ PICKUP_REQUESTS : requests
  USERS ||--o{ PICKUP_REQUESTS : collects
  USERS ||--o{ NOTIFICATIONS : receives
  USERS o|--o{ DISPOSAL_REPORTS : reports
  USERS ||--o{ SCATTERED_REPORTS : files
  USERS ||--o{ ROLE_CHANGE_REQUESTS : requests
  USERS ||--o{ COLLECTION_PINS : creates
  USERS ||--o{ COLLECTION_SCHEDULES : creates
  USERS {
    text id PK
    text full_name
    text email UK
    text phone UK
    text password_hash
    text role
  }
  PENDING_REGISTRATIONS {
    text id PK
    text email UK
    text password_hash
    text otp_hash
    text otp_expires
  }
  PICKUP_REQUESTS {
    text id PK
    text code UK
    text requester_id FK
    text collector_id FK
    text type
    text waste_type
    text pickup_date
    integer stage
    real lat
    real lng
  }
  NOTIFICATIONS { integer id PK text user_id FK text title text unread }
  DISPOSAL_REPORTS { text id PK text reporter_id FK text status real lat real lng }
  SCATTERED_REPORTS { text id PK text collector_id FK text place real lat real lng }
  COLLECTION_PINS { text id PK text title real lat real lng text barangay }
  COLLECTION_SCHEDULES { text id PK text area text day_of_week text waste_category text time_window }
  ANNOUNCEMENTS { text id PK text title text body }
  ROLE_CHANGE_REQUESTS { text id PK text user_id FK text wanted_role text status }
```

Tables: users and temporary pending registrations; pickup requests hold regular/special request workflow, location, payment-demo flag, collector assignment and proof; notifications are per-user; disposal reports support guest reporters and review; scattered reports are submitted by collectors; pins and schedules hold public collection data; announcements hold notices; role change requests track requested roles. Nonempty user email/phone are unique. Pending registration data is temporary until OTP verification. Some created_by/reviewed_by columns are not foreign-key constrained. Foreign keys are enabled by the server.
