// Caddy with the standard modules, built here so that go.mod decides the library versions.
// This is Caddy's documented way to make a custom build, see cmd/caddy/main.go upstream.
package main

import (
	_ "time/tzdata"

	caddycmd "github.com/caddyserver/caddy/v2/cmd"

	_ "github.com/caddyserver/caddy/v2/modules/standard"
)

func main() {
	caddycmd.Main()
}
