import { splitNameAtMatches } from '@/lib/model-choice/matchModelNames';

/** Shows a model's name with the parts that match the search text highlighted. */
export function MatchedName({ name, query }: { name: string; query: string }) {
  return splitNameAtMatches(name, query).map(({ text, isMatch }, index) =>
    isMatch ? (
      <b
        key={index}
        className="font-strong text-foreground underline decoration-line-heavy underline-offset-2"
      >
        {text}
      </b>
    ) : (
      text
    )
  );
}
