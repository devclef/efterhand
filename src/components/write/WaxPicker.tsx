// The six wax colours (spec 22, design.md "Seal"). Native radio buttons, so
// the arrow keys work. A colour means nothing, and no word here says it does.

import { useId } from "react";

import { WAX_COLOURS, type WaxColour } from "@/components/wax/params";

import { WRITE_COPY } from "./copy";
import discs from "./wax-swatches.module.css";
import styles from "./WaxPicker.module.css";

/** Red. */
export const DEFAULT_WAX: WaxColour = WAX_COLOURS[0];

export interface WaxPickerProps {
  wax: WaxColour;
  onChange: (wax: WaxColour) => void;
}

export function WaxPicker({ wax, onChange }: WaxPickerProps) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={WRITE_COPY.waxColour} className={styles.group}>
      {WAX_COLOURS.map((colour) => (
        <label key={colour} className={styles.swatch}>
          <input
            type="radio"
            name={name}
            value={colour}
            aria-label={WRITE_COPY.waxNames[colour]}
            checked={colour === wax}
            onChange={() => onChange(colour)}
            className={styles.radio}
          />
          <span aria-hidden="true" className={`${styles.disc} ${discs[colour]}`} />
        </label>
      ))}
    </div>
  );
}
