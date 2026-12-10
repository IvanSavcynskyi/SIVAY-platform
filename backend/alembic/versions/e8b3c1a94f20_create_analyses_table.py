"""create_analyses_table

Revision ID: e8b3c1a94f20
Revises: d4e7f2109a12
Create Date: 2026-12-10 10:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e8b3c1a94f20'
down_revision: Union[str, Sequence[str], None] = 'd4e7f2109a12'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'analyses',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('field_id', sa.Integer(), nullable=False),
        sa.Column('plot_id', sa.Integer(), nullable=True),
        sa.Column('recommendation_id', sa.String(), nullable=True),
        sa.Column('snapshot_id', sa.String(), nullable=True),
        sa.Column('status', sa.String(), nullable=False),
        sa.Column('harvest_year', sa.Integer(), nullable=False),
        sa.Column('as_of_date', sa.Date(), nullable=False),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(['field_id'], ['fields.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['plot_id'], ['plots.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        if_not_exists=True,
    )
    op.create_index(op.f('ix_analyses_user_id'), 'analyses', ['user_id'], unique=False, if_not_exists=True)
    op.create_index(op.f('ix_analyses_field_id'), 'analyses', ['field_id'], unique=False, if_not_exists=True)
    op.create_index(op.f('ix_analyses_plot_id'), 'analyses', ['plot_id'], unique=False, if_not_exists=True)
    op.create_index(
        op.f('ix_analyses_recommendation_id'),
        'analyses',
        ['recommendation_id'],
        unique=False,
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_index(op.f('ix_analyses_recommendation_id'), table_name='analyses')
    op.drop_index(op.f('ix_analyses_plot_id'), table_name='analyses')
    op.drop_index(op.f('ix_analyses_field_id'), table_name='analyses')
    op.drop_index(op.f('ix_analyses_user_id'), table_name='analyses')
    op.drop_table('analyses')
