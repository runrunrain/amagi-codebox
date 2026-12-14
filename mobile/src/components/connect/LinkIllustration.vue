<template>
  <svg class="link-illustration" viewBox="0 0 336 200" fill="none" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
    <defs>
      <pattern id="dot-field" x="3" y="3" width="13" height="13" patternUnits="userSpaceOnUse">
        <circle cx="1.2" cy="1.2" r="1.1" fill="var(--VT-border-strong)" opacity=".36" />
      </pattern>
      <linearGradient id="coral" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#FFB07A"/><stop offset="1" stop-color="#DA6137"/>
      </linearGradient>
    </defs>
    <rect x="9" y="10" width="318" height="180" rx="70" fill="url(#dot-field)" />
    <ellipse cx="167" cy="169" rx="132" ry="13" fill="var(--VT-surface-raised)"/>
    <g stroke="#292723" stroke-width="2.4">
      <path d="M64 53q0-10 10-10h144q10 0 10 10v94H64z" fill="#BEB7A9"/>
      <path d="M60 53q0-10 10-10h144q10 0 10 10v94H60z" fill="#FFFDF6"/>
      <rect x="69" y="52" width="146" height="86" rx="4" fill="#302F2C"/>
      <path d="M60 147h164l20 16H40z" fill="#F3EEE4"/>
      <path d="M40 163h204q0 8-9 8H49q-9 0-9-8z" fill="#D7D0C3"/>
      <path d="M118 163l5-6h38l5 6M72 152h139" stroke-width="1.6" />
    </g>
    <g fill="#FEF6E1">
      <circle cx="81" cy="63" r="2.3" fill="#FD9569"/><circle cx="89" cy="63" r="2.3"/><circle cx="97" cy="63" r="2.3" opacity=".6"/>
    </g>
    <path d="M82 82l6 5-6 5m13 0h10" stroke="#FF996A" stroke-width="3"/>
    <path d="M82 105h56m8 0h22m-86 10h33" stroke="#F4EEE0" stroke-width="3" opacity=".77"/>
    <path d="M124 115h22" stroke="#FBA573" stroke-width="3"/>
    <path d="M163 86h57q16 0 16 16v15" stroke="#FA8753" stroke-width="3" stroke-dasharray="4 6" />
    <circle cx="159" cy="86" r="5" fill="#FF965B"/>
    <g stroke="#292723" stroke-width="2.4" transform="rotate(8 248 125)">
      <rect x="212" y="74" width="64" height="101" rx="12" fill="#B4AB9E"/>
      <rect x="216" y="74" width="64" height="101" rx="12" fill="#FFFCF5"/>
      <rect x="221" y="79" width="54" height="91" rx="8" fill="url(#coral)" stroke-width="1.6"/>
      <path d="M241 84h14m-16 81h18" stroke-width="3" />
      <g stroke="#FFFDF7" stroke-width="2.6">
        <path d="M232 117v-7h7m18 0h7v7m0 16v7h-7m-18 0h-7v-7"/>
        <path d="M240 123l6 6 10-10" stroke-width="3.5"/>
      </g>
    </g>
    <g stroke="var(--orange)" stroke-width="3">
      <path d="M243 35q17-13 33 0m-27 7q11-8 21 0m-15 7q5-4 9 0"/>
      <circle cx="259" cy="55" r="1.2"/>
      <path d="M43 62v12m-6-6h12m241 37v10m-5-5h10m-194-89v8m-4-4h8" stroke-width="2"/>
    </g>
  </svg>
</template>
<style scoped>
.link-illustration { display: block; width: 100%; max-width: 360px; max-height: 29dvh; margin-inline: auto; }
</style>
