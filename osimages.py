"""Operating-system catalog shared by the panel and node agents."""
import os, threading, urllib.request, shutil
def _o(i, n, slug, color, kvm=None, lxc=None): return {"id": i, "name": n, "slug": slug, "color": color, "kvm": kvm, "lxc": lxc}
CATALOG = [
 _o("ubuntu22", "Ubuntu 22.04 LTS", "ubuntu", "E95420", "https://cloud-images.ubuntu.com/jammy/current/jammy-server-cloudimg-amd64.img", "images:ubuntu/22.04"),
 _o("ubuntu24", "Ubuntu 24.04 LTS", "ubuntu", "E95420", "https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img", "images:ubuntu/24.04"),
 _o("debian12", "Debian 12", "debian", "A81D33", "https://cloud.debian.org/images/cloud/bookworm/latest/debian-12-genericcloud-amd64.qcow2", "images:debian/12"),
 _o("rocky9", "Rocky Linux 9", "rockylinux", "10B981", "https://dl.rockylinux.org/pub/rocky/9/images/x86_64/Rocky-9-GenericCloud.latest.x86_64.qcow2", "images:rockylinux/9"),
 _o("alma9", "AlmaLinux 9", "almalinux", "0F4266", "https://repo.almalinux.org/almalinux/9/cloud/x86_64/images/AlmaLinux-9-GenericCloud-latest.x86_64.qcow2", "images:almalinux/9"),
 _o("alpine", "Alpine Linux", "alpinelinux", "0D597F", None, "images:alpine/3.20"),
 _o("fedora", "Fedora", "fedora", "51A2DA", None, "images:fedora/40"),
 _o("arch", "Arch Linux", "archlinux", "1793D1", None, "images:archlinux"),
]
BY_ID = {o["id"]: o for o in CATALOG}
def get(i): return BY_ID.get(i or "")
def supports(i, kind): o = get(i); return bool(o and o.get(kind))
def public(): return [{"id": o["id"], "name": o["name"], "slug": o["slug"], "color": o["color"], "kvm": bool(o["kvm"]), "lxc": bool(o["lxc"])} for o in CATALOG]
_LOCKS, _GL = {}, threading.Lock()
def ensure_image(i, folder, legacy=None):
    """Download the KVM cloud image for OS `i` on first use. Returns the local path."""
    o = get(i)
    if not o or not o["kvm"]: raise RuntimeError("That OS is not available for KVM.")
    os.makedirs(folder, exist_ok=True); path = os.path.join(folder, i + ".qcow2")
    if i == "ubuntu22" and legacy and os.path.isfile(legacy) and not os.path.isfile(path): return legacy
    with _GL: lk = _LOCKS.setdefault(i, threading.Lock())
    with lk:
        if os.path.isfile(path) and os.path.getsize(path) > 50_000_000: return path
        tmp = path + ".part"
        req = urllib.request.Request(o["kvm"], headers={"User-Agent": "BlazeNodes/1.0"})
        with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f: shutil.copyfileobj(r, f, 1 << 20)
        if os.path.getsize(tmp) < 50_000_000: os.remove(tmp); raise RuntimeError("Image download looks incomplete.")
        os.replace(tmp, path); return path
