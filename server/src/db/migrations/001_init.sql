CREATE TABLE universities (
  id text PRIMARY KEY, name text NOT NULL, short text NOT NULL,
  type text NOT NULL CHECK (type IN ('public','private','international','special')),
  division text NOT NULL, district text NOT NULL, locality text NOT NULL DEFAULT '',
  lat double precision NOT NULL CHECK (lat BETWEEN 20.3 AND 26.8), lng double precision NOT NULL CHECK (lng BETWEEN 87.9 AND 92.8),
  scale smallint NOT NULL CHECK (scale BETWEEN 1 AND 3), aka text NOT NULL DEFAULT '', active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX universities_division ON universities (division);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL, username text NOT NULL, password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'player' CHECK (role IN ('player','admin')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','banned')),
  token_version int NOT NULL DEFAULT 0,
  avatar text NOT NULL DEFAULT 'falcon', home_university_id text REFERENCES universities(id) ON DELETE SET NULL,
  xp int NOT NULL DEFAULT 0 CHECK (xp >= 0), coins int NOT NULL DEFAULT 300 CHECK (coins >= 0), energy int NOT NULL DEFAULT 100 CHECK (energy >= 0),
  research int NOT NULL DEFAULT 100 CHECK (research >= 0), reputation int NOT NULL DEFAULT 0 CHECK (reputation >= 0),
  rating int NOT NULL DEFAULT 1000, campaign_stage int NOT NULL DEFAULT 1,
  login_streak int NOT NULL DEFAULT 0, last_daily date, leaderboard_hidden boolean NOT NULL DEFAULT false,
  settings jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email ON users (lower(email));
CREATE UNIQUE INDEX users_username ON users (lower(username));

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE, family uuid NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user ON refresh_tokens (user_id);

CREATE TABLE matches (
  id uuid PRIMARY KEY, mode text NOT NULL, scope jsonb NOT NULL, status text NOT NULL DEFAULT 'active',
  state jsonb NOT NULL, outcome jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz
);
CREATE INDEX matches_status ON matches (status, updated_at DESC);
CREATE TABLE match_players (
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE, slot smallint NOT NULL,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL, name text NOT NULL, won boolean, PRIMARY KEY (match_id, slot)
);
CREATE INDEX match_players_user ON match_players (user_id, match_id);

CREATE TABLE battles (
  id text PRIMARY KEY, match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  clock int NOT NULL, attack_type text NOT NULL, from_uid text NOT NULL, to_uid text NOT NULL,
  attacker_user_id uuid REFERENCES users(id) ON DELETE SET NULL, defender_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  attacker_name text NOT NULL, defender_name text, success boolean NOT NULL, captured boolean NOT NULL,
  damage int NOT NULL, score int NOT NULL, report jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX battles_match ON battles (match_id, clock DESC);
CREATE INDEX battles_target ON battles (to_uid, created_at DESC);
CREATE INDEX battles_recent ON battles (created_at DESC);

-- Append-only ledger. Every ranking is computed from it, so no counter can drift.
CREATE TABLE score_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id uuid, mode text NOT NULL, division text NOT NULL,
  attack int NOT NULL DEFAULT 0, defense int NOT NULL DEFAULT 0, captures int NOT NULL DEFAULT 0, wins int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX score_events_time ON score_events (created_at);
CREATE INDEX score_events_user ON score_events (user_id, created_at);
CREATE INDEX score_events_division ON score_events (division, created_at);

CREATE TABLE campus_records (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, university_id text NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
  power int NOT NULL, level int NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, university_id)
);
CREATE INDEX campus_records_power ON campus_records (power DESC);

CREATE TABLE missions (
  id text PRIMARY KEY, title text NOT NULL, description text NOT NULL, period text NOT NULL CHECK (period IN ('daily','weekly')),
  metric text NOT NULL, op text NOT NULL CHECK (op IN ('add','max')), target int NOT NULL CHECK (target > 0), reward jsonb NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE mission_progress (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, mission_id text NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  period_key text NOT NULL, progress int NOT NULL DEFAULT 0, claimed_at timestamptz, PRIMARY KEY (user_id, mission_id, period_key)
);
CREATE TABLE user_stats (user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, metric text NOT NULL, value int NOT NULL DEFAULT 0, PRIMARY KEY (user_id, metric));
CREATE TABLE user_achievements (user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, achievement_id text NOT NULL, earned_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, achievement_id));
CREATE TABLE inventory (user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, item_id text NOT NULL, qty int NOT NULL CHECK (qty >= 0), PRIMARY KEY (user_id, item_id));
CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL, title text NOT NULL, body text NOT NULL DEFAULT '', read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications (user_id, created_at DESC);

CREATE TABLE game_config (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE suspicious_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid REFERENCES users(id) ON DELETE CASCADE, kind text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}', reviewed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX suspicious_events_open ON suspicious_events (reviewed, created_at DESC);
CREATE TABLE admin_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, admin_id uuid REFERENCES users(id) ON DELETE SET NULL, action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
