import { Link } from '@tanstack/react-router';
import a from './Article.module.css';

export function Why() {
  return (
    <article className={`wrap ${a.article}`}>
      <p className="eyebrow">Why Receipts exists</p>
      <h1>The year you forgot is still the year you did.</h1>
      <p className={a.lede}>
        Every December, engineers open a blank document for a self-review, a promotion case or a year-end
        summary, and try to remember an entire year of work. Almost nobody remembers March.
      </p>

      <h2>We undersell ourselves, in a predictable way</h2>
      <p>
        Memory keeps the big launch and the bad outage. It drops the hundred small things in between. So
        people scroll back through months of pull requests, give up halfway, and write a review that is
        shorter and vaguer than the year they actually had.
      </p>
      <p>The work that disappears first is the work that helped other people.</p>

      <h2>Glue work</h2>
      <p>
        In her talk <a href="https://noidea.dog/glue">“Being Glue”</a>, Tanya Reilly describes the engineer
        who reviews everyone’s code, notices the flaky test, writes the onboarding doc, and unblocks the
        teammate who’s stuck. That work holds teams together. It also rarely looks like “output” when review
        season comes, so the people doing it can be passed over for promotion.
      </p>
      <blockquote>
        If this describes you, congratulations: you’re the glue.
        <cite>
          Tanya Reilly, <a href="https://noidea.dog/glue">Being Glue</a>
        </cite>
      </blockquote>
      <p>
        That’s why Receipts has a pile called <strong>Helped</strong>, why reviews are counted per person, and
        why the sentence it is proudest to write is the plain one: “You reviewed 61 pull requests. That’s 61
        times you made someone’s code better.”
      </p>

      <h2>The brag document nobody keeps</h2>
      <p>
        Julia Evans made the case for writing your wins down as they happen in{' '}
        <a href="https://jvns.ca/blog/brag-documents/">“Get your work recognized: write a brag document”</a>{' '}
        (2019). It is wonderful advice, and it asks for a habit most of us never keep.
      </p>
      <blockquote>
        You don’t have to try to make your work sound better than it is. Just make it sound exactly as good as
        it is!
        <cite>
          Julia Evans,{' '}
          <a href="https://jvns.ca/blog/brag-documents/">Get your work recognized: write a brag document</a>
        </cite>
      </blockquote>
      <p>
        Receipts is a brag document that keeps itself. Your activity is already recorded; Receipts gathers it,
        sorts it, and writes it up. Today’s Receipt adds the part GitHub can’t see, in thirty seconds a
        morning, so next December is easy.
      </p>

      <h2>What we believe</h2>
      <ul>
        <li>
          <strong>Proof over polish.</strong> An AI can make anyone sound impressive. Receipts only lets it
          say what your records support, and shows you the receipt for every line.
        </li>
        <li>
          <strong>Exactly as good as it is.</strong> No inflated verbs, no invented impact, no numbers we
          can’t count.
        </li>
        <li>
          <strong>Plain words.</strong> Your manager’s manager should understand every sentence.
        </li>
        <li>
          <strong>Your data, briefly.</strong> Read-only access, private work kept private, and one button to
          delete everything.
        </li>
      </ul>
      <p style={{ marginTop: '2.4rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/sample" className="btn">
          See a sample year
        </Link>
        <Link to="/engineering" className="btn ghost">
          How it’s built
        </Link>
      </p>
    </article>
  );
}
