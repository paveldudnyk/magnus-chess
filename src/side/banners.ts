export interface Banner {
  /** Вертикальная картинка для широких экранов, например 160×600 или 300×600. */
  tall: string
  /** Горизонтальная для узких экранов, где места по бокам нет, например 320×100. */
  wide: string
  /** Куда ведёт клик. */
  link: string
  /** Описание картинки для тех, кто её не видит. */
  text: string
}

/**
 * Баннеры слева и справа. Пока null, на их месте пустая рамка.
 *
 * Положите картинки рядом с этим файлом и подключите:
 *
 *   import tall from './spring-160x600.png'
 *   import wide from './spring-320x100.png'
 *   export const left: Banner | null = { tall, wide, link: 'https://example.com', text: 'Описание' }
 *
 * Картинки отдаёт сам сайт под именами без слов вроде «banner», поэтому списки
 * блокировщиков их не узнают. Код рекламных сетей (AdSense и подобных) сюда вставлять
 * бесполезно: его блокируют по адресу сервера.
 */
export const left: Banner | null = null
export const right: Banner | null = null
