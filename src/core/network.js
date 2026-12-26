// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Qué direcciones de este equipo puede alcanzar un teléfono, y cuál es la más probable.
const os = require('node:os'), dgram = require('node:dgram');

const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const VPN = /^(utun|tun|tap|wg|zt|ppp|ipsec|tailscale)|vpn|wireguard|nordlynx|tap-windows|wintun|proton|mullvad|zerotier|hamachi|anyconnect|globalprotect|fortinet|warp/i;
const VIRTUAL = /^(bridge|br-|docker|veth|virbr|vmnet|vboxnet|awdl|llw)|virtual|vethernet|vmware|hyper-v|wsl/i;
// Prefijos de fabricante: VirtualBox, VMware, Hyper-V, Parallels, QEMU/KVM, Xen y Docker.
const VIRTUAL_MAC = /^(08:00:27|0a:00:27|00:05:69|00:0c:29|00:1c:14|00:50:56|00:15:5d|00:1c:42|52:54:00|00:16:3e|02:42)/i;
const NO_MAC = '00:00:00:00:00:00';
const HOST_ONLY = /^192\.168\.56\./; // la red que VirtualBox crea por defecto

// Un túnel no tiene dirección MAC, o es de un solo equipo (/32). Los adaptadores TAP de Windows empiezan en 00:ff.
const isVpn = a => VPN.test(a.name) || a.mac === NO_MAC || /^00:ff:/i.test(a.mac || '') || a.netmask === '255.255.255.255';
const isVirtual = a => isVpn(a) || VIRTUAL.test(a.name) || VIRTUAL_MAC.test(a.mac || '') || HOST_ONLY.test(a.address);

/**
 * Direcciones de la red local. Primero la que el equipo usa para salir a la red (route), salvo que sea una VPN; después la
 * wifi, las demás y, al final y marcadas, las de máquinas virtuales y VPN.
 */
function lanAddresses(all = os.networkInterfaces(), route = null) {
  const list = Object.entries(all).flatMap(([name, l]) => (l || []).filter(a => (a.family === 'IPv4' || a.family === 4) && !a.internal && PRIVATE.test(a.address)).map(a => ({ ...a, name })));
  const main = list.find(a => a.address === route && !isVpn(a));
  const rank = a => (a === main ? 0 : isVirtual(a) ? 3 : /^(en0$|wl|wi-?fi)/i.test(a.name) ? 1 : 2);
  // Lo virtual por donde sí se sale a la red (un puente, un conmutador externo de Hyper-V) es la red de verdad.
  return list.sort((a, b) => rank(a) - rank(b)).map(a => ({ name: a.name, address: a.address, virtual: a !== main && isVirtual(a) }));
}

/** Dirección con que este equipo sale a la red, o null. «Conectar» un socket UDP solo consulta la tabla de rutas: no envía nada. */
function routeAddress(target = '192.0.2.1') { // reservada para documentación: no es de nadie
  return new Promise(resolve => {
    const s = dgram.createSocket('udp4');
    // Sin salida, el sistema puede no dar error y dejar la dirección en 0.0.0.0.
    const end = address => { try { s.close(); } catch {} resolve(address === '0.0.0.0' ? null : address); };
    s.on('error', () => end(null));
    try { s.connect(9, target, e => { if (e) return end(null); try { end(s.address().address); } catch { end(null); } }); } catch { end(null); }
  });
}
module.exports = { lanAddresses, routeAddress };
