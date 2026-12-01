"""AI suggested replies and the monthly budget (F16 slice 1, D-227..D-232).

- `businesses.ai_settings`: `{enabled, tone}`, validated by the API (app/modules/ai/schemas.py,
  mirroring packages/shared/src/aiSettings.ts). A constant default, so adding it doesn't rewrite the
  table; `{}` reads as AI off, friendly tone.
- `ai_usage`: one row per business per month (`period` = the first day of the UTC month). The
  service reserves a suggestion with
  `INSERT … ON CONFLICT (business_id, period) DO UPDATE SET suggestions = ai_usage.suggestions + 1
  WHERE ai_usage.suggestions < :cap RETURNING` before any provider call and gives it back on a
  failure; token counts are added after the call. The provider is a self-hosted Ollama server
  (D-227), so there is no per-token cost to track; the cap protects the server's capacity (D-229).
  Counts only: no prompt or reply text is ever stored (D-230).
  Checks keep the counters non-negative (a double release can't go below zero unnoticed).

Revision ID: 0008
Revises: 0007
"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE businesses ADD COLUMN ai_settings jsonb NOT NULL DEFAULT '{}'::jsonb")
    op.execute(
        """
        CREATE TABLE ai_usage (
            business_id uuid NOT NULL,
            period date NOT NULL,
            suggestions integer NOT NULL DEFAULT 0,
            input_tokens bigint NOT NULL DEFAULT 0,
            output_tokens bigint NOT NULL DEFAULT 0,
            CONSTRAINT ai_usage_pkey PRIMARY KEY (business_id, period),
            CONSTRAINT ai_usage_business_id_fkey FOREIGN KEY (business_id)
                REFERENCES businesses (id) ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT ai_usage_period_check CHECK (extract(day FROM period) = 1),
            CONSTRAINT ai_usage_counts_check CHECK (
                suggestions >= 0 AND input_tokens >= 0 AND output_tokens >= 0
            )
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE ai_usage")
    op.execute("ALTER TABLE businesses DROP COLUMN ai_settings")
