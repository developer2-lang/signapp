-- =============================================================================
-- IUOVA SIGN — Visual template editor layout
-- -----------------------------------------------------------------------------
-- Supports the visual Template Editor page. Adds ONE nullable jsonb column to
-- the existing templates table that stores the visual document layout produced
-- by the editor (elements, positions, styles, tables, images and signing-field
-- markers). The existing `body` text column remains the source of truth for
-- envelope generation, merge-field detection and PDF rendering.
--
-- Backward compatible:
--   * Existing rows are left untouched (the column is nullable).
--   * Templates without a layout continue to work exactly as before.
--   * A fresh database can apply the migration without any seed data.
-- =============================================================================

alter table templates
  add column if not exists editor_layout jsonb;