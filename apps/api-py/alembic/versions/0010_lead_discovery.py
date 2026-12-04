"""Lead discovery (F36): shared sources and posts, each business's settings and matches.

`discovery_sources` and `discovery_posts` hold public content collected once for everyone, so they
have no `business_id`. No author name or profile is stored. `discovery_watches` and
`discovery_leads` are tenant-owned.

Revision ID: 0010
Revises: 0009
"""

from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE discovery_sources (
            id uuid PRIMARY KEY,
            adapter varchar(30) NOT NULL,
            name varchar(120) NOT NULL,
            config jsonb NOT NULL DEFAULT '{}'::jsonb,
            authorization_note varchar(500) NOT NULL,
            enabled boolean NOT NULL DEFAULT true,
            cursor text,
            interval_s integer NOT NULL,
            min_interval_s integer NOT NULL,
            max_interval_s integer NOT NULL,
            next_run_at timestamptz NOT NULL DEFAULT now(),
            lease_until timestamptz,
            failures integer NOT NULL DEFAULT 0,
            last_error varchar(60),
            last_collected_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX discovery_sources_due_idx ON discovery_sources (next_run_at) WHERE enabled")
    op.execute("""
        CREATE TABLE discovery_posts (
            id uuid PRIMARY KEY,
            source_id uuid NOT NULL REFERENCES discovery_sources(id) ON DELETE CASCADE,
            external_id varchar(200) NOT NULL,
            content_hash char(64) NOT NULL,
            url varchar(2000) NOT NULL,
            text varchar(4000) NOT NULL,
            posted_at timestamptz NOT NULL,
            collected_at timestamptz NOT NULL DEFAULT now(),
            classified_at timestamptz,
            classify_after timestamptz NOT NULL DEFAULT now(),
            attempts integer NOT NULL DEFAULT 0,
            classified_by varchar(10),
            is_request boolean,
            category varchar(40),
            city varchar(40),
            confidence real,
            UNIQUE (source_id, external_id),
            UNIQUE (content_hash)
        )
    """)
    op.execute(
        "CREATE INDEX discovery_posts_pending_idx ON discovery_posts (classify_after) "
        "WHERE classified_at IS NULL"
    )
    op.execute("CREATE INDEX discovery_posts_collected_idx ON discovery_posts (collected_at)")
    op.execute("""
        CREATE TABLE discovery_watches (
            business_id uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
            enabled boolean NOT NULL DEFAULT false,
            categories jsonb NOT NULL DEFAULT '[]'::jsonb,
            areas jsonb NOT NULL DEFAULT '[]'::jsonb,
            keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
            exclude_keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
            updated_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE discovery_leads (
            id uuid PRIMARY KEY,
            business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
            post_id uuid NOT NULL REFERENCES discovery_posts(id) ON DELETE CASCADE,
            status varchar(10) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'saved', 'dismissed')),
            created_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (business_id, post_id)
        )
    """)
    op.execute("CREATE INDEX discovery_leads_list_idx ON discovery_leads (business_id, status, created_at)")
    op.execute("CREATE INDEX discovery_leads_post_idx ON discovery_leads (post_id)")
    op.execute("""
        CREATE TABLE discovery_usage (
            day date PRIMARY KEY,
            ai_calls integer NOT NULL DEFAULT 0
        )
    """)


def downgrade() -> None:
    for table in (
        "discovery_usage",
        "discovery_leads",
        "discovery_watches",
        "discovery_posts",
        "discovery_sources",
    ):
        op.execute(f"DROP TABLE {table}")
