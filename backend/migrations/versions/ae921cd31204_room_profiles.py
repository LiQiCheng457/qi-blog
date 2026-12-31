"""Private room saves."""
from alembic import op
import sqlalchemy as sa

revision = "ae921cd31204"
down_revision = "65a56808b14b"


def upgrade():
    if not sa.inspect(op.get_bind()).has_table("room_profiles"):
        op.create_table(
            "room_profiles",
            sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("version", sa.Integer, nullable=False),
            sa.Column("snapshot", sa.Text, nullable=False),
            sa.Column("notes", sa.Text, nullable=False),
            sa.Column("enabled", sa.Boolean, nullable=False),
        )


def downgrade():
    op.drop_table("room_profiles")
