// fmt-check checks tracked and new, non-ignored Go files without changing them.
package main

import (
	"bytes"
	"errors"
	"fmt"
	"go/format"
	"os"
	"os/exec"
)

func main() {
	files, err := exec.Command(
		"git", "ls-files", "--cached", "--others", "--exclude-standard", "--deduplicate", "-z", "--", "*.go",
	).Output()
	if err != nil {
		fmt.Fprintln(os.Stderr, "list Go files:", err)
		os.Exit(1)
	}
	failed := false
	for _, name := range bytes.Split(files, []byte{0}) {
		if len(name) == 0 {
			continue
		}
		raw, err := os.ReadFile(string(name))
		if errors.Is(err, os.ErrNotExist) {
			// Git still lists tracked files deleted from the working tree.
			continue
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			failed = true
			continue
		}
		formatted, err := format.Source(raw)
		if err != nil || !bytes.Equal(raw, formatted) {
			fmt.Println(string(name))
			failed = true
		}
	}
	if failed {
		fmt.Fprintln(os.Stderr, "Go formatting differs; run make fmt and review changes.")
		os.Exit(1)
	}
	fmt.Println("Go formatting: PASS")
}
