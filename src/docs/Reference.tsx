// The function reference: every builtin, grouped, with prose and live examples.

import { fnAnchor } from './fnDocs'
import { LiveExample } from './LiveExample'
import { Formula, H3, P, Rich } from './prose'
import { groupAnchor, REF_GROUPS } from './toc'

export function Reference() {
  return (
    <>
      {REF_GROUPS.map((g) => (
        <section key={g.id}>
          <H3 id={groupAnchor(g.id)} className="mt-12 text-xl">
            {g.title}
          </H3>
          <P className="mt-2 text-muted-foreground">
            <Rich text={g.intro} />
          </P>
          {g.entries.map((e) => (
            <article key={e.name} className="mt-8 border-t border-dashed pt-6 first-of-type:border-t-0">
              <h4 id={fnAnchor(e.name)} data-toc className="group scroll-mt-20 font-mono text-[15px] font-semibold">
                {e.sig}
                <a
                  href={`#${fnAnchor(e.name)}`}
                  aria-label={`Link to ${e.name}`}
                  className="ml-2 font-sans font-normal text-muted-foreground/0 group-hover:text-muted-foreground/60 hover:text-foreground!"
                >
                  #
                </a>
              </h4>
              <p className="mt-1 text-sm text-muted-foreground">{e.doc}</p>
              {e.fn ? (
                <>
                  <P className="mt-3">
                    <Rich text={e.fn.text} />
                  </P>
                  {e.fn.formula ? <Formula>{e.fn.formula}</Formula> : null}
                  {e.fn.examples.map((x, i) => (
                    <LiveExample key={i} example={x} />
                  ))}
                </>
              ) : null}
            </article>
          ))}
        </section>
      ))}
    </>
  )
}
