/**
 * 絵と音の置き場 (media/) から、読みに行く先を引く。
 *
 * 組み立てると、名前に中身の符号が付いて assets/ に入る。本番の nginx が長く保存させるのは
 * assets/ だけで、ほかは no-store。public/ に置くと、開くたびに 17 MB を読み直すことになり、
 * 書き文字も、出るたびに遅れる。
 */
const files = import.meta.glob<string>('/media/{art,audio}/**/*.{webp,m4a}', {
  eager: true,
  query: '?url',
  import: 'default',
})

export function media(path: string): string {
  const u = files[`/media/${path}`]
  if (!u) throw new Error(`media/${path} がない`)
  return u
}

/** 電波が途切れても、間をあけて読み直す。途中まで届いて切れたときも、はじめから */
export async function stubborn<T>(job: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await job()
    } catch (e) {
      if (i >= tries) throw e
      await new Promise((ok) => setTimeout(ok, 350 * 2.5 ** (i - 1)))
    }
  }
}
