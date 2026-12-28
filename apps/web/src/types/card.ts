/** A card to print or write to an NFC tag. */
export interface PhysicalCard {
  kind: 'player' | 'action';
  /** Credential value or action card value */
  value: string;
  /** Printed on the card */
  title: string;
}
