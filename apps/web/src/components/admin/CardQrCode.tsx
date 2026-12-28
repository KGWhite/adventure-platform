import { QRCodeSVG } from 'qrcode.react';

/** QR code of a card link, with the white margin scanners need. */
export function CardQrCode({ link, className }: { link: string; className?: string }) {
  return <QRCodeSVG value={link} level="M" marginSize={4} className={className} title={link} />;
}
