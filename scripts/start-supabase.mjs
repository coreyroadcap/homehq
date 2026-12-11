import { execFileSync } from 'node:child_process'

const networkName = 'supabase_network_homehq'
const bindingOption = 'com.docker.network.bridge.host_binding_ipv4'

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8' }).trim()
}

let dockerHost
try {
  dockerHost = process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT
    ? process.env.DOCKER_HOST
    : docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}')

  if (!dockerHost.startsWith('unix://')) {
    throw new Error('Select a local Unix-socket Docker context before starting HomeHQ.')
  }

  const engineVersion = docker('version', '--format', '{{.Server.Version}}')
  const engineMajor = Number.parseInt(engineVersion, 10)
  if (!Number.isInteger(engineMajor) || engineMajor < 28) {
    throw new Error(`HomeHQ requires Docker Engine 28 or later for loopback publishing. Found ${engineVersion}.`)
  }

  const network = JSON.parse(docker('network', 'inspect', networkName))[0]
  if (network.Driver !== 'bridge' || network.EnableIPv6 || network.Options?.[bindingOption] !== '127.0.0.1') {
    throw new Error(`The Docker network ${networkName} must be an IPv4 bridge bound to 127.0.0.1.`)
  }
} catch (error) {
  console.error(error.message)
  console.error('See the local Docker and Supabase setup in README.md.')
  process.exit(1)
}

execFileSync('npm', ['run', '--silent', 'db:cli', '--', 'start', '--network-id', networkName], {
  stdio: 'inherit',
  env: { ...process.env, DOCKER_HOST: dockerHost, SUPABASE_EXPERIMENTAL_STACK: '0' },
})
