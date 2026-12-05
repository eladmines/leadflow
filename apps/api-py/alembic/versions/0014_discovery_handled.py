"""Discovery: a match the business has dealt with (D-254)."""

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def _allow(statuses: str) -> None:
    op.execute("ALTER TABLE discovery_leads DROP CONSTRAINT discovery_leads_status_check")
    op.execute(
        "ALTER TABLE discovery_leads ADD CONSTRAINT discovery_leads_status_check "
        f"CHECK (status IN ({statuses}))"
    )


def upgrade() -> None:
    _allow("'new', 'saved', 'handled', 'dismissed'")


def downgrade() -> None:
    op.execute("UPDATE discovery_leads SET status = 'saved' WHERE status = 'handled'")
    _allow("'new', 'saved', 'dismissed'")
