# Test stand-in for libubox jshn: same calls, simpler storage.
json_load() { eval "$(json-vars "$1")"; }
json_get_var() { eval "$1=\${J_$2-}"; }
json_init() { :>"$MOCK/out"; }
_j() { printf '%s\037%s\037%s\n' "$1" "$2" "$3" >>"$MOCK/out"; }
json_add_boolean() { _j b "$1" "$2"; }; json_add_int() { _j i "$1" "$2"; }; json_add_string() { _j s "$1" "$2"; }
json_add_array() { _j a "$1"; }; json_add_object() { _j o "$1"; }; json_close_object() { _j c; }; json_close_array() { _j c; }
json_dump() { cat "$MOCK/out"; }
