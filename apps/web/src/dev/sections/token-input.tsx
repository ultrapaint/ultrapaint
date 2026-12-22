import {
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
} from "../../components/ui/token-input.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const message = [
  "Match ",
  { label: "Checkout", type: "page", value: "checkout" },
  " to ",
  { label: "Pricing", type: "page", value: "pricing" },
  " and keep its header.",
];

export default () => (
  <>
    <Specimen className="w-72" name="Empty">
      <TokenInput>
        <TokenInputEditor
          aria-label="Message"
          placeholder="What should change?"
        />
      </TokenInput>
    </Specimen>
    <Specimen className="w-72" name="Pages in the text">
      <TokenInput defaultValue={message}>
        <TokenInputEditor aria-label="Message" />
      </TokenInput>
    </Specimen>
    <Specimen className="w-72" name="Plain, in a box of its own">
      <div className="rounded-lg border border-border bg-muted has-[[role=textbox]:focus-visible]:border-ring">
        <TokenInput defaultValue={message}>
          <TokenInputEditor
            aria-label="Message"
            className="min-h-16 px-3 py-2 font-body"
            variant="plain"
          />
        </TokenInput>
      </div>
    </Specimen>
    <Specimen className="w-72" name="Selected and pending">
      <TokenInput
        defaultValue={message}
        renderToken={(token) => (
          <TokenInputToken
            {...(token.value === "checkout"
              ? { "data-selected": "" }
              : { "data-pending": "" })}
          >
            {token.label}
            <TokenInputTokenRemove />
          </TokenInputToken>
        )}
      >
        <TokenInputEditor aria-label="Message" />
      </TokenInput>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen className="w-72" key={name} name={name}>
        <TokenInput>
          <TokenInputEditor
            aria-label="Message"
            data-force={force}
            placeholder="What should change?"
          />
        </TokenInput>
      </Specimen>
    ))}
    <Specimen className="w-72" name="Disabled">
      <TokenInput defaultValue={message} disabled>
        <TokenInputEditor aria-label="Message" />
      </TokenInput>
    </Specimen>
    <Specimen className="w-72" name="Invalid">
      <TokenInput>
        <TokenInputEditor
          aria-invalid
          aria-label="Message"
          placeholder="What should change?"
        />
      </TokenInput>
    </Specimen>
  </>
);
