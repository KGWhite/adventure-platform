import type { Credential } from '../../types/auth.js';

export function CredentialList({ credentials }: { credentials: Credential[] }) {
  if (credentials.length === 0) return <p>還沒有冒險者證，請到公會櫃檯領取。</p>;
  return credentials.map((card) => (
    <p key={card.id} className="home-line">
      <span>
        {card.type === 'QRCODE' ? 'QR Code' : card.type} {card.value}
      </span>
      <span>{card.enabled ? '使用中' : '已停用'}</span>
    </p>
  ));
}
