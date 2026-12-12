"""Print the deduplicated HIGH/CRITICAL inventory and installed package paths."""

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

for path in map(Path, sys.argv[1:]):
    results = json.loads(path.read_text()).get("Results", [])
    findings = defaultdict(set)
    counts = Counter()
    secrets = 0
    for result in results:
        secrets += len(result.get("Secrets") or [])
        for item in result.get("Vulnerabilities") or []:
            target = item.get("PkgPath") or result["Target"]
            if result["Class"] == "os-pkgs":
                category = "base-os"
            elif target.lstrip("/").startswith("usr/local/lib/node_modules/"):
                category = "base-tooling"
            else:
                category = "image-app-npm"
            key = (category, item["Severity"], item["VulnerabilityID"],
                   item["PkgName"], item["InstalledVersion"], item.get("FixedVersion", ""))
            findings[key].add(target)
    print(path.stem)
    for key, targets in sorted(findings.items()):
        counts[key[:2]] += 1
        print("\t".join((*key, ", ".join(sorted(targets)))))
    print("Totals:", dict(sorted(counts.items())), "secret findings:", secrets)
