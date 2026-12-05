"""An automatic task for every new inbound lead (D-256).

Revision ID: 0015
Revises: 0014
"""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def _allow(kinds: str) -> None:
    op.execute("ALTER TABLE tasks DROP CONSTRAINT tasks_auto_kind_check")
    op.execute(
        "ALTER TABLE tasks ADD CONSTRAINT tasks_auto_kind_check "
        f"CHECK (auto_kind IS NULL OR auto_kind IN ({kinds}))"
    )


def upgrade() -> None:
    _allow("'quote_followup', 'appointment_confirm', 'new_lead'")
    op.execute(
        "CREATE UNIQUE INDEX tasks_open_auto_new_lead_key ON tasks (lead_id) "
        "WHERE auto_kind = 'new_lead' AND status = 'OPEN' AND lead_id IS NOT NULL"
    )
    op.execute("ALTER TABLE businesses ADD COLUMN task_auto_new_lead boolean NOT NULL DEFAULT true")


def downgrade() -> None:
    op.execute("ALTER TABLE businesses DROP COLUMN task_auto_new_lead")
    op.execute("DROP INDEX tasks_open_auto_new_lead_key")
    op.execute("UPDATE tasks SET auto_kind = NULL WHERE auto_kind = 'new_lead'")
    _allow("'quote_followup', 'appointment_confirm'")
