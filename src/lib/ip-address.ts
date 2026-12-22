/**
 * Reading IP addresses: the numbers in an IPv6 one, for the outbound guard
 * (lib/net-guard.ts), and what the limits on sign-ins and the like count a
 * visitor's address as (lib/rate-limit.ts).
 */

/**
 * Expands an IPv6 address into its eight 16-bit groups, or null if it can't
 * be read. Works on the numbers rather than the text because the same
 * address has many spellings: `new URL()` rewrites `[::ffff:127.0.0.1]` to
 * `[::ffff:7f00:1]`, so a check that only recognised the dotted form would
 * wave the hex form straight through.
 */
export function ipv6Groups(ip: string): number[] | null {
  let addr = ip.toLowerCase().split("%")[0]; // strip zone id

  // A trailing dotted quad (::ffff:10.0.0.1) is the last two groups.
  const dotted = addr.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(2).map(Number);
    if ([a, b, c, d].some((n) => n > 255)) return null;
    addr = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;

  const groups = [...head, ...Array<string>(missing).fill("0"), ...tail].map((g) =>
    /^[0-9a-f]{1,4}$/.test(g) ? Number.parseInt(g, 16) : NaN,
  );
  return groups.some(Number.isNaN) ? null : groups;
}

/** The IPv4 address carried in two IPv6 groups, as a dotted quad. */
export function embeddedIpv4(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
}

/** An address as a proxy may write it in a header, without the port and
 *  brackets some add: "[2001:db8::1]:443" and "203.0.113.9:51234" (a new
 *  port for every connection) are the address alone. */
export function withoutPort(address: string): string {
  return /^\[([^\]]+)\](?::\d+)?$/.exec(address)?.[1] ?? /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(address)?.[1] ?? address;
}

/**
 * What a limit counts a visitor's address as. An IPv4 address is itself,
 * also written as IPv6 ("::ffff:203.0.113.9"). An IPv6 one is its first 64
 * bits: a home or a rented server is given all the addresses that share
 * them, 18 billion billion, so counting each on its own would limit no one
 * who can pick a new one for every try. Anything else counts as it is.
 */
export function limitAddress(ip: string): string {
  const groups = ip.includes(":") ? ipv6Groups(ip) : null;
  if (!groups) return ip;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) return embeddedIpv4(groups[6], groups[7]);
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(":")}::/64`;
}
