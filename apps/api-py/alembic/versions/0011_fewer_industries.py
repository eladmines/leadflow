"""Merge overlapping industries (D-246). Not reversible: the old code is not kept."""

import sqlalchemy as sa

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

MERGED = (
    ("barber", "beauty"),
    ("makeup", "nails"),
    ("hairremoval", "nails"),
    ("fitness", "studio"),
    ("yoga", "studio"),
    ("martialarts", "studio"),
    ("videography", "photo"),
    ("music", "tutoring"),
    ("languages", "tutoring"),
    ("childcare", "kids"),
    ("coaching", "therapy"),
    ("psychology", "therapy"),
    ("physio", "alternative"),
    ("nutrition", "alternative"),
    ("speech", "alternative"),
    ("trades", "renovation"),
    ("painter", "renovation"),
    ("tires", "garage"),
    ("carwash", "garage"),
    ("motorcycle", "garage"),
    ("towing", "garage"),
    ("cafe", "restaurant"),
    ("foodtruck", "restaurant"),
    ("vet", "pets"),
    ("architecture", "designer"),
    ("services", "other"),
)


def upgrade() -> None:
    # Videographers booked appointments; "photo" would switch their bot to the event questions.
    op.execute(
        "UPDATE businesses SET whatsapp_bot_flow = 'appointment' "
        "WHERE industry = 'videography' AND whatsapp_bot_flow IS NULL"
    )
    for old, new in MERGED:
        params = {"old": old, "new": new}
        for table, column in (("businesses", "industry"), ("discovery_posts", "category")):
            op.execute(
                sa.text(f"UPDATE {table} SET {column} = :new WHERE {column} = :old").bindparams(**params)
            )
        # A list of codes: replace, without repeating one that is already there.
        op.execute(
            sa.text(
                "UPDATE discovery_watches SET categories = CASE "
                "WHEN CAST(:new AS text) = 'other' OR categories ? CAST(:new AS text) "
                "THEN categories - CAST(:old AS text) "
                "ELSE (categories - CAST(:old AS text)) || to_jsonb(CAST(:new AS text)) END "
                "WHERE categories ? CAST(:old AS text)"
            ).bindparams(**params)
        )


def downgrade() -> None:
    pass
