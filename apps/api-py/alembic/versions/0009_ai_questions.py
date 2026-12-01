"""Ask-your-business questions quota (F16 slice 2, D-233..D-235).

`ai_usage.questions`: questions asked this month, reserved atomically before the model call with the
same `INSERT … ON CONFLICT (business_id, period) DO UPDATE SET questions = ai_usage.questions + 1
WHERE ai_usage.questions < :cap RETURNING` pattern as `suggestions`, and given back on a failure.
A constant default, so adding it doesn't rewrite the table. Counts only: questions and answers are
never stored (D-233).

Revision ID: 0009
Revises: 0008
"""

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE ai_usage ADD COLUMN questions integer NOT NULL DEFAULT 0")
    op.execute("ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_questions_check CHECK (questions >= 0)")


def downgrade() -> None:
    op.execute("ALTER TABLE ai_usage DROP CONSTRAINT ai_usage_questions_check")
    op.execute("ALTER TABLE ai_usage DROP COLUMN questions")
