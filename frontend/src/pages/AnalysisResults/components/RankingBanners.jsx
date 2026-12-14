import { InfoNote } from '../../NewAnalysis/components/ui';

/**
 * Пояснення до рейтингу: вердикт моделі, відсутня економіка, застереження про орієнтовність.
 * Не показується для відповідей старої версії моделі без рейтингу.
 */
export default function RankingBanners({ ranking }) {
  if (!ranking?.isModern) return null;

  const verdictTone = ranking.noProfitableCrop || !ranking.primaryOk ? 'warning' : 'info';

  return (
    <div className="flex flex-col gap-3">
      {ranking.verdict && <InfoNote tone={ranking.economicsUnknown ? 'info' : verdictTone}>{ranking.verdict}</InfoNote>}
      {ranking.economicsUnknown && (
        <InfoNote tone="warning">
          <strong>Економіку не розраховано:</strong> бракує цін або витрат. Рейтинг показує лише придатність, а
          індекс вигідності не визначено.
        </InfoNote>
      )}
      <p className="m-0 text-[12.5px] leading-[1.5] text-muted">
        Орієнтовна придатність і орієнтовна маржа. Ваги та пороги моделі експериментальні, тому це не гарантія врожаю
        чи прибутку.
      </p>
    </div>
  );
}
