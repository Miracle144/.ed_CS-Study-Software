ALTER TABLE resources
  ADD COLUMN IF NOT EXISTS file_size_bytes BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'resources_file_size_bytes_nonnegative'
      AND conrelid = 'resources'::regclass
  ) THEN
    ALTER TABLE resources
      ADD CONSTRAINT resources_file_size_bytes_nonnegative
      CHECK (file_size_bytes >= 0);
  END IF;
END
$$;
