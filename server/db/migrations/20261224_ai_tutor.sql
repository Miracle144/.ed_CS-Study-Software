CREATE TABLE IF NOT EXISTS resource_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (resource_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS resource_chunks_content_fts_idx
  ON resource_chunks USING GIN (to_tsvector('english', content));
CREATE INDEX IF NOT EXISTS resource_chunks_course_resource_idx
  ON resource_chunks (course_id, resource_id, chunk_index);

CREATE TABLE IF NOT EXISTS tutor_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  message_count INTEGER NOT NULL DEFAULT 0 CHECK (message_count >= 0),
  UNIQUE (user_id, usage_date)
);
