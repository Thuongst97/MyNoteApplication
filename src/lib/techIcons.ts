/**
 * Tech icons for pages, callouts and text, beyond emoji:
 * - vector icons (network, database, hardware, software, code, security, cloud, vehicle…), stored as "icon:<key>[:<color>]";
 * - protocol and format badges (CAN, SOME/IP, MQTT, USB…), stored as "badge:<TEXT>[:<color>]".
 * A plain emoji is stored as itself. Only names and colors from these lists are ever drawn.
 */
import type { LucideIcon } from 'lucide-react'
import {
  Activity, Antenna, AppWindow, AppWindowMac, Archive, ArrowLeftRight, ArrowUpDown, Atom, AudioWaveform, Barcode, Battery,
  BatteryCharging, BatteryFull, BatteryLow, Bell, Binary, Blocks, Bluetooth, BookOpen, Bot, Box, Boxes, Braces, Brain, BrainCircuit,
  Bug, BugOff, Building, Bus, Cable, Calculator, Calendar, Camera, Car, CarFront, ChartBar, ChartLine, ChartPie, CircleAlert,
  CircleCheck, CircuitBoard, ClipboardCheck, Clock, Cloud, CloudCog, CloudDownload, CloudOff, CloudUpload, Code, CodeXml, Cog,
  Compass, Component, Computer, Container, Cpu, Database, DatabaseBackup, DatabaseZap, Disc3, Download, Earth, EthernetPort, Eye,
  Factory, File as FileIcon, FileCode, FileText, Files, Flag, FlaskConical, Folder, FolderOpen, FolderTree, Fuel, Gamepad2, Gauge, GitBranch,
  GitFork, GitMerge, GitPullRequest, Globe, Gpu, GraduationCap, HardDrive, HardDriveDownload, HardDriveUpload, Hash, HdmiPort,
  Headphones, Hourglass, Image as ImageIcon, Inbox, Info, Joystick, Key, KeyRound, Keyboard, Languages, Laptop, Layers, LayoutDashboard,
  LayoutGrid, Lightbulb, Link, ListChecks, ListTodo, Lock, LockKeyhole, Logs, Mail, Map as MapIcon, MapPin, MemoryStick, MessageSquare,
  MessagesSquare, Mic, Microchip, Microscope, Milestone, Monitor, MonitorSmartphone, Mouse, Navigation, Network, Nfc, Package,
  Package2, PcCase, PenLine, Plug, PlugZap, Power, Printer, Projector, Puzzle, QrCode, Radio, RadioTower, RefreshCw, Repeat,
  Rocket, Route, Router, Rss, Satellite, SatelliteDish, Save, ScanFace, ScanLine, ScanSearch, ScrollText, Search, Send, Server, ServerCog,
  ServerCrash, ServerOff, Settings, Share2, Shield, ShieldAlert, ShieldCheck, Sigma, Signal, SlidersHorizontal, Smartphone,
  Sparkles, Speaker, Split, SquareTerminal, Store, Table, Tablet, Target, Terminal, TestTube, TestTubes, Thermometer, Timer,
  ToggleLeft, TrafficCone, TriangleAlert, Truck, Tv, Unplug, Upload, Usb, User, UserCog, Users, Variable, Video, Volume2,
  Warehouse, Watch, Webcam, Webhook, Wifi, WifiOff, Workflow, Wrench, Zap,
} from 'lucide-react'

export interface TechIcon {
  key: string
  label: string
  Icon: LucideIcon
  words: string
}
export interface TechIconGroup {
  name: string
  icons: TechIcon[]
}

/** [key, component, extra search words]: the label is made from the key. */
type Row = [string, LucideIcon, string?]
const GROUPS: [string, Row[]][] = [
  ['Network & Connectivity', [
    ['network', Network, 'topology lan'], ['router', Router, 'gateway switch routing'], ['ethernet', EthernetPort, 'port lan rj45'],
    ['cable', Cable, 'wire harness connection'], ['wifi', Wifi, 'wireless wlan'], ['wifi-off', WifiOff, 'offline no connection'],
    ['bluetooth', Bluetooth, 'ble wireless'], ['nfc', Nfc, 'contactless'], ['signal', Signal, 'cellular mobile 4g 5g lte'],
    ['antenna', Antenna, 'radio rf'], ['radio-tower', RadioTower, 'broadcast cell tower'], ['radio', Radio, 'fm am tuner'],
    ['satellite', Satellite, 'gps gnss space'], ['satellite-dish', SatelliteDish, 'receiver'], ['globe', Globe, 'internet web www'],
    ['earth', Earth, 'world global'], ['link', Link, 'url connection'], ['unplug', Unplug, 'disconnect'],
    ['webhook', Webhook, 'callback event'], ['rss', Rss, 'feed'], ['share', Share2, 'share distribute'],
    ['send', Send, 'transmit message'], ['inbox', Inbox, 'receive queue'], ['mail', Mail, 'email'],
    ['messages', MessagesSquare, 'chat communication'], ['arrows-exchange', ArrowLeftRight, 'request response bidirectional'],
    ['arrows-up-down', ArrowUpDown, 'upload download traffic'], ['split', Split, 'branch fork demux'],
  ]],
  ['Database & Storage', [
    ['database', Database, 'db sql storage'], ['database-backup', DatabaseBackup, 'restore backup'], ['database-zap', DatabaseZap, 'cache fast redis'],
    ['server', Server, 'backend host'], ['server-cog', ServerCog, 'config admin'], ['server-crash', ServerCrash, 'down outage error'],
    ['server-off', ServerOff, 'offline'], ['hard-drive', HardDrive, 'disk hdd ssd storage'], ['hard-drive-download', HardDriveDownload, 'save write'],
    ['hard-drive-upload', HardDriveUpload, 'read load'], ['save', Save, 'disk floppy'], ['disc', Disc3, 'cd dvd'],
    ['archive', Archive, 'zip backup'], ['folder', Folder, 'directory'], ['folder-open', FolderOpen, 'directory'],
    ['folder-tree', FolderTree, 'hierarchy structure'], ['table', Table, 'grid rows columns'], ['layers', Layers, 'stack layer architecture'],
  ]],
  ['Hardware & Devices', [
    ['usb', Usb, 'port connector'], ['cpu', Cpu, 'processor soc chip'], ['microchip', Microchip, 'chip ic mcu microcontroller ecu'],
    ['circuit-board', CircuitBoard, 'pcb electronics board'], ['memory', MemoryStick, 'ram dram'], ['gpu', Gpu, 'graphics card'],
    ['pc-case', PcCase, 'tower computer'], ['computer', Computer, 'desktop pc'], ['monitor', Monitor, 'display screen'],
    ['laptop', Laptop, 'notebook'], ['tablet', Tablet, 'ipad'], ['smartphone', Smartphone, 'phone mobile'],
    ['multi-device', MonitorSmartphone, 'responsive cross platform'], ['watch', Watch, 'wearable smartwatch'], ['keyboard', Keyboard, 'input'],
    ['mouse', Mouse, 'pointer'], ['printer', Printer, 'print'], ['webcam', Webcam, 'camera video'],
    ['camera', Camera, 'sensor image'], ['tv', Tv, 'television display'], ['projector', Projector, 'presentation'],
    ['hdmi', HdmiPort, 'video port'], ['speaker', Speaker, 'audio'], ['volume', Volume2, 'sound audio'],
    ['mic', Mic, 'microphone voice'], ['headphones', Headphones, 'audio headset'], ['plug', Plug, 'power connector'],
    ['plug-zap', PlugZap, 'charging ev charger'], ['power', Power, 'on off'], ['battery', Battery, 'energy'],
    ['battery-charging', BatteryCharging, 'charge ev'], ['battery-full', BatteryFull, 'charged'], ['battery-low', BatteryLow, 'empty'],
    ['zap', Zap, 'electric power voltage'], ['thermometer', Thermometer, 'temperature sensor'], ['gauge', Gauge, 'speed meter performance dashboard'],
    ['joystick', Joystick, 'controller input'], ['gamepad', Gamepad2, 'game controller'],
  ]],
  ['Software & Apps', [
    ['app-window', AppWindow, 'application app software program window'], ['app-window-mac', AppWindowMac, 'application mac'], ['dashboard', LayoutDashboard, 'ui panel'],
    ['grid', LayoutGrid, 'apps launcher'], ['package', Package, 'software release module library'], ['package-2', Package2, 'bundle'],
    ['boxes', Boxes, 'modules packages microservices'], ['box', Box, 'component'], ['blocks', Blocks, 'building blocks modules'],
    ['puzzle', Puzzle, 'plugin extension integration'], ['component', Component, 'module'], ['container', Container, 'docker kubernetes'],
    ['settings', Settings, 'configuration preferences software'], ['cog', Cog, 'service engine'], ['sliders', SlidersHorizontal, 'parameters tuning'],
    ['toggle', ToggleLeft, 'feature flag switch'], ['refresh', RefreshCw, 'update sync'], ['repeat', Repeat, 'loop cycle'],
    ['download', Download, 'install'], ['upload', Upload, 'deploy publish'], ['bell', Bell, 'notification alert'],
    ['search', Search, 'find'], ['scan-search', ScanSearch, 'inspect analyze'], ['eye', Eye, 'monitor observe view'],
    ['user', User, 'account person'], ['user-cog', UserCog, 'admin'], ['users', Users, 'team group'],
    ['languages', Languages, 'translation i18n'], ['image', ImageIcon, 'picture graphics'], ['video', Video, 'media'],
  ]],
  ['Code & Development', [
    ['code', Code, 'source software programming'], ['code-xml', CodeXml, 'html xml markup'], ['braces', Braces, 'json object'],
    ['terminal', Terminal, 'shell console cli'], ['terminal-window', SquareTerminal, 'command line'], ['file-code', FileCode, 'source file'],
    ['binary', Binary, 'bits firmware'], ['variable', Variable, 'parameter'], ['sigma', Sigma, 'math formula'],
    ['hash', Hash, 'id checksum'], ['bug', Bug, 'defect issue'], ['bug-off', BugOff, 'fixed resolved'],
    ['git-branch', GitBranch, 'version control'], ['git-merge', GitMerge, 'merge'], ['git-pull-request', GitPullRequest, 'pr review'],
    ['git-fork', GitFork, 'fork'], ['workflow', Workflow, 'pipeline ci cd'], ['logs', Logs, 'log trace'],
    ['scroll', ScrollText, 'log changelog spec'], ['test-tube', TestTube, 'test'], ['test-tubes', TestTubes, 'test suite'],
    ['flask', FlaskConical, 'experiment lab'], ['microscope', Microscope, 'analysis debug'], ['list-checks', ListChecks, 'checklist test cases'],
    ['list-todo', ListTodo, 'tasks backlog'], ['clipboard-check', ClipboardCheck, 'review verification'], ['milestone', Milestone, 'release roadmap'],
    ['rocket', Rocket, 'launch deploy'], ['calculator', Calculator, 'compute'],
  ]],
  ['Security', [
    ['shield', Shield, 'security protection'], ['shield-check', ShieldCheck, 'secure verified safe'], ['shield-alert', ShieldAlert, 'vulnerability threat'],
    ['lock', Lock, 'encrypted secure'], ['lock-keyhole', LockKeyhole, 'private'], ['key', Key, 'secret credential'],
    ['key-round', KeyRound, 'certificate token'], ['scan-face', ScanFace, 'biometric identity'], ['qr-code', QrCode, 'scan'],
    ['barcode', Barcode, 'scan'], ['scan-line', ScanLine, 'scanner'],
  ]],
  ['Cloud & AI', [
    ['cloud', Cloud, 'saas hosting'], ['cloud-cog', CloudCog, 'cloud service config'], ['cloud-upload', CloudUpload, 'deploy sync'],
    ['cloud-download', CloudDownload, 'fetch sync'], ['cloud-off', CloudOff, 'offline'], ['bot', Bot, 'ai assistant robot'],
    ['brain-circuit', BrainCircuit, 'ai ml neural network'], ['brain', Brain, 'ai intelligence'], ['sparkles', Sparkles, 'ai magic new'],
    ['atom', Atom, 'science react'],
  ]],
  ['Vehicle & Navigation', [
    ['car', Car, 'vehicle automotive'], ['car-front', CarFront, 'vehicle automotive'], ['bus', Bus, 'vehicle transport'],
    ['truck', Truck, 'vehicle logistics'], ['fuel', Fuel, 'gas petrol'], ['navigation', Navigation, 'gps direction'],
    ['map', MapIcon, 'navigation'], ['map-pin', MapPin, 'location gps'], ['compass', Compass, 'heading direction'],
    ['route', Route, 'path trip'], ['traffic-cone', TrafficCone, 'roadwork warning'], ['wrench', Wrench, 'repair service maintenance'],
  ]],
  ['Data & Status', [
    ['activity', Activity, 'monitoring signal heartbeat'], ['chart-line', ChartLine, 'trend graph'], ['chart-bar', ChartBar, 'statistics'],
    ['chart-pie', ChartPie, 'share distribution'], ['audio-waveform', AudioWaveform, 'signal wave'], ['file', FileIcon, 'document'],
    ['file-text', FileText, 'document spec'], ['files', Files, 'documents'], ['book', BookOpen, 'documentation manual'],
    ['pen', PenLine, 'edit write'], ['message', MessageSquare, 'comment'], ['circle-check', CircleCheck, 'done ok pass success'],
    ['circle-alert', CircleAlert, 'error fail'], ['triangle-alert', TriangleAlert, 'warning caution'], ['info', Info, 'information'],
    ['clock', Clock, 'time'], ['timer', Timer, 'latency stopwatch'], ['hourglass', Hourglass, 'waiting pending'],
    ['calendar', Calendar, 'date schedule'], ['target', Target, 'goal'], ['flag', Flag, 'milestone'],
    ['lightbulb', Lightbulb, 'idea'], ['graduation-cap', GraduationCap, 'learning training'], ['building', Building, 'company office'],
    ['factory', Factory, 'manufacturing production plant'], ['warehouse', Warehouse, 'logistics storage'], ['store', Store, 'shop marketplace'],
  ]],
]

const label = (key: string) => key.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const TECH_ICON_GROUPS: TechIconGroup[] = GROUPS.map(([name, rows]) => ({
  name,
  icons: rows.map(([key, Icon, words = '']) => ({ key, label: label(key), Icon, words: `${key.replace(/-/g, ' ')} ${words}`.toLowerCase() })),
}))
const BY_KEY = new Map(TECH_ICON_GROUPS.flatMap((g) => g.icons.map((i) => [i.key, i] as const)))

/** Protocol, bus and format badges: [text, search words]. */
export const BADGES: [string, string][] = [
  ['CAN', 'can bus controller area network'], ['CAN FD', 'can fd flexible data rate'], ['LIN', 'lin bus'], ['FlexRay', 'flexray bus'],
  ['SOME/IP', 'someip some ip service oriented middleware'], ['DoIP', 'doip diagnostics over ip'], ['UDS', 'uds diagnostics'], ['ETH', 'ethernet'],
  ['TCP', 'tcp transport'], ['UDP', 'udp transport datagram'], ['IP', 'ip internet protocol'], ['IPv6', 'ipv6'],
  ['HTTP', 'http web'], ['HTTPS', 'https tls secure web'], ['REST', 'rest api'], ['gRPC', 'grpc rpc protobuf'],
  ['MQTT', 'mqtt iot pubsub'], ['DDS', 'dds data distribution pubsub'], ['WS', 'websocket'], ['TLS', 'tls ssl encryption'],
  ['DNS', 'dns domain'], ['SSH', 'ssh secure shell'], ['FTP', 'ftp file transfer'], ['VPN', 'vpn tunnel'],
  ['OPC UA', 'opc ua industrial'], ['Modbus', 'modbus industrial'], ['I2C', 'i2c bus'], ['SPI', 'spi bus'],
  ['UART', 'uart serial'], ['USB', 'usb'], ['BLE', 'ble bluetooth low energy'], ['Wi-Fi', 'wifi wireless'],
  ['5G', '5g cellular'], ['LTE', 'lte 4g cellular'], ['GPS', 'gps gnss location'], ['NFC', 'nfc'],
  ['API', 'api interface'], ['SDK', 'sdk kit'], ['SQL', 'sql database query'], ['JSON', 'json data format'],
  ['XML', 'xml format'], ['YAML', 'yaml config'], ['CSV', 'csv data'], ['PDF', 'pdf document'],
  ['UI', 'ui user interface'], ['UX', 'ux user experience'], ['AI', 'ai artificial intelligence'], ['ML', 'ml machine learning'],
  ['CI/CD', 'ci cd pipeline'], ['QA', 'qa quality testing'], ['DEV', 'development'], ['PROD', 'production'],
  ['v1.0', 'version release'], ['HW', 'hardware'], ['SW', 'software'], ['FW', 'firmware'], ['OS', 'operating system'],
  ['APP', 'application app'], ['DB', 'database'], ['LAN', 'lan local network'], ['WAN', 'wan network'], ['IoT', 'iot internet of things'], ['ECU', 'ecu control unit'], ['BETA', 'beta preview'], ['NEW', 'new'], ['TODO', 'todo task'],
]
const BADGE_TEXT = /^[A-Za-z0-9 /+.-]{1,8}$/

/** Colors an icon or badge can have (default: text color for icons, blue for badges). */
export const ICON_COLORS = {
  gray: '#787774',
  blue: '#2383e2',
  teal: '#0f9b8e',
  green: '#3d9a50',
  orange: '#d9730d',
  yellow: '#dfab01',
  red: '#e03e3e',
  purple: '#9065b0',
  pink: '#c14c8a',
} as const
export type IconColor = keyof typeof ICON_COLORS
const isColor = (c: string | undefined): c is IconColor => !!c && c in ICON_COLORS

export type ParsedIcon =
  | { kind: 'emoji'; text: string }
  | { kind: 'icon'; icon: TechIcon; color: IconColor | null }
  | { kind: 'badge'; text: string; color: IconColor }

/** What a stored icon string means; unknown icon names and colors fall back safely. */
export function parseIcon(value: string): ParsedIcon {
  if (value.startsWith('icon:')) {
    const [, key, color] = value.split(':')
    const icon = BY_KEY.get(key)
    if (icon) return { kind: 'icon', icon, color: isColor(color) ? color : null }
    return { kind: 'emoji', text: '▫️' }
  }
  if (value.startsWith('badge:')) {
    const rest = value.slice(6)
    const i = rest.lastIndexOf(':')
    const color = i > 0 ? rest.slice(i + 1) : undefined
    const text = isColor(color) ? rest.slice(0, i) : rest
    if (BADGE_TEXT.test(text)) return { kind: 'badge', text, color: isColor(color) ? color : 'blue' }
    return { kind: 'emoji', text: '▫️' }
  }
  return { kind: 'emoji', text: value }
}

export const iconValue = (key: string, color: IconColor | null) => `icon:${key}${color ? `:${color}` : ''}`
export const badgeValue = (text: string, color: IconColor | null) => `badge:${text}${color && color !== 'blue' ? `:${color}` : ''}`

/** Plain-text stand-in (titles, Markdown, copied text): the emoji, "[CAN]" or the icon's name. */
export function iconText(value: string): string {
  const p = parseIcon(value)
  return p.kind === 'emoji' ? p.text : p.kind === 'badge' ? `[${p.text}]` : `[${p.icon.label}]`
}

export interface IconSearchHit {
  value: string
  label: string
}

/**
 * Icons and badges whose words start with every word of the query ("can" finds CAN, not "scan"):
 * an exact name first (":database" → the database icon, not the SQL badge), then whole words, then word starts.
 */
export function searchTechIcons(query: string, color: IconColor | null = null, limit = 60): IconSearchHit[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const terms = q.split(/[\s/]+/).filter(Boolean)
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '')
  const hits: { hit: IconSearchHit; score: number }[] = []
  const consider = (value: string, label: string, name: string, words: string) => {
    const list = words.split(/[\s/]+/)
    if (!terms.every((t) => list.some((w) => w.startsWith(t)))) return
    const score = norm(name) === norm(q) ? 0 : ` ${words} `.includes(` ${q} `) ? 1 : 2
    hits.push({ hit: { value, label }, score })
  }
  for (const [text, words] of BADGES) consider(badgeValue(text, color), text, text, `${text.toLowerCase()} ${words}`)
  for (const g of TECH_ICON_GROUPS) for (const i of g.icons) consider(iconValue(i.key, color), i.label, i.key, i.words)
  return hits
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((h) => h.hit)
}
