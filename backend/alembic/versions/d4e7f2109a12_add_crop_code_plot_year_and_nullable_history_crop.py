"""add_crop_code_plot_year_and_nullable_history_crop

Revision ID: d4e7f2109a12
Revises: c1f8a9234b01
Create Date: 2026-12-08 18:50:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4e7f2109a12'
down_revision: Union[str, Sequence[str], None] = 'c1f8a9234b01'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CROP_CODE_SEED: list[tuple[str, str]] = [
    ("Пшениця озима", "wheat_winter"),
    ("Пшениця яра", "wheat_spring"),
    ("Пшениця тверда", "wheat_durum"),
    ("Кукурудза", "maize_grain"),
    ("Ячмінь озимий", "barley_winter"),
    ("Ячмінь ярий", "barley_spring"),
    ("Жито", "rye"),
    ("Овес", "oat"),
    ("Просо", "millet"),
    ("Гречка", "buckwheat"),
    ("Сорго", "sorghum"),
    ("Тритикале", "triticale"),
    ("Соя", "soybean"),
    ("Горох", "pea_dry"),
    ("Соняшник", "sunflower"),
    ("Ріпак озимий", "rapeseed_winter"),
    ("Ріпак ярий", "rapeseed_spring"),
    ("Гірчиця", "mustard"),
    ("Цукровий буряк", "sugar_beet"),
]


def upgrade() -> None:
    # 1. Додавання поля code до crops та заповнення кодів для 19 культур
    op.add_column('crops', sa.Column('code', sa.String(), nullable=True))
    op.create_index(op.f('ix_crops_code'), 'crops', ['code'], unique=True)

    crops_table = sa.table(
        'crops',
        sa.column('name', sa.String()),
        sa.column('code', sa.String()),
    )
    for crop_name, crop_code in CROP_CODE_SEED:
        op.execute(
            crops_table.update()
            .where(crops_table.c.name == crop_name)
            .values(code=crop_code)
        )

    # 2. Додавання року (year) до plots для зберігання геометрії окремо по сезонах
    op.add_column(
        'plots',
        sa.Column('year', sa.Integer(), server_default='2026', nullable=False),
    )
    op.create_index(op.f('ix_plots_year'), 'plots', ['year'], unique=False)
    op.alter_column('plots', 'year', server_default=None)

    # 3. Дозвіл NULL для plot_history.crop_id (порожні сезони / history_gaps)
    op.alter_column(
        'plot_history',
        'crop_id',
        existing_type=sa.INTEGER(),
        nullable=True,
    )
    op.drop_constraint('plot_history_crop_id_fkey', 'plot_history', type_='foreignkey')
    op.create_foreign_key(
        'plot_history_crop_id_fkey',
        'plot_history',
        'crops',
        ['crop_id'],
        ['id'],
        ondelete='SET NULL',
    )


def downgrade() -> None:
    op.drop_constraint('plot_history_crop_id_fkey', 'plot_history', type_='foreignkey')
    op.create_foreign_key(
        'plot_history_crop_id_fkey',
        'plot_history',
        'crops',
        ['crop_id'],
        ['id'],
        ondelete='RESTRICT',
    )
    op.alter_column(
        'plot_history',
        'crop_id',
        existing_type=sa.INTEGER(),
        nullable=False,
    )

    op.drop_index(op.f('ix_plots_year'), table_name='plots')
    op.drop_column('plots', 'year')

    op.drop_index(op.f('ix_crops_code'), table_name='crops')
    op.drop_column('crops', 'code')
