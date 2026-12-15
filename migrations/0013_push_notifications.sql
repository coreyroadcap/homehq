-- Web Push notifications for the Home Screen app (iPhone iOS 16.4+, and other browsers).
-- The Worker makes its own VAPID key pair the first time someone turns notifications on,
-- so there is no secret to set up. Only one row ever exists.
create table push_settings (
  id integer primary key check (id = 1),
  public_key text not null,
  private_jwk text not null,
  subject text not null,
  created_at text not null
);

-- One row per phone/browser that turned notifications on. The push service gives each one an endpoint URL.
create table push_subscriptions (
  id text primary key,
  household_id text not null references households(id),
  endpoint text not null unique check (substr(endpoint, 1, 8) = 'https://' and length(endpoint) <= 2000),
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 16 and 32),
  email text not null,
  device_id text,
  label text check (label is null or length(label) <= 80),
  created_at text not null,
  last_sent_at text
);
create index push_subscriptions_household_idx on push_subscriptions(household_id);

-- Notifications already sent (an event reminder, a day's upkeep summary), so each goes out only once.
create table push_deliveries (
  key text primary key,
  sent_at text not null
);
create index push_deliveries_sent_idx on push_deliveries(sent_at);
