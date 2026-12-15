"""İlk şema (modellerden oluşturulur).

Revision ID: 0001
Revises:
"""
from alembic import op

from app.core.db import Base
from app.models import tables  # noqa: F401

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    Base.metadata.create_all(bind=op.get_bind())


def downgrade() -> None:
    Base.metadata.drop_all(bind=op.get_bind())
