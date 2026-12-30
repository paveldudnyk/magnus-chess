import { useI18n } from '../i18n'
import type { Banner } from './banners'

// Имена классов здесь намеренно нейтральные: по словам вроде «ad» и «banner» элементы
// прячут общие правила блокировщиков.
export function SidePanel({ content, side }: { content: Banner | null; side: 'left' | 'right' }) {
  const { t } = useI18n()
  return (
    <section className={`side side-${side}`}>
      {content ? (
        <>
          <p className="side-note">{t.sideLabel}</p>
          <a href={content.link} target="_blank" rel="nofollow noopener" className="side-body">
            <picture>
              <source media="(min-width: 84rem)" srcSet={content.tall} />
              <img src={content.wide} alt={content.text} draggable={false} />
            </picture>
          </a>
        </>
      ) : (
        <p className="side-body side-empty">{t.sideEmpty}</p>
      )}
    </section>
  )
}
