import frida
import sys
import time
import json

# =================================================================
# PIXEL GUN 3D (PC) FULL DUMPER 2026
# =================================================================
# Этот скрипт объединяет поиск паттернов и логику дампа в одном файле.
# Требуется: pip install frida-tools
# =================================================================

JS_CODE = """
const GameAssembly = Process.getModuleByName("GameAssembly.dll");

// Актуальные паттерны для поиска базовых функций IL2CPP (2025-2026)
const Patterns = {
    il2cpp_domain_get: "48 83 EC 28 48 8B 05 ? ? ? ? 48 85 C0 75 05 E8 ? ? ? ? 48 8B 05 ? ? ? ? 48 83 C4 28 C3",
    il2cpp_domain_get_assemblies: "48 89 5C 24 ? 57 48 83 EC 20 48 8B DA 48 8B F9 48 85 C9 74 2E",
    il2cpp_assembly_get_image: "48 8B 01 C3",
    il2cpp_image_get_class_count: "48 8B 41 18 C3",
    il2cpp_image_get_class: "48 89 5C 24 ? 57 48 83 EC 20 48 8B DA 48 8B F9 48 85 C9 74 35",
    il2cpp_class_get_name: "48 8B 41 10 C3",
    il2cpp_class_get_namespace: "48 8B 41 18 C3",
    il2cpp_class_get_methods: "48 89 5C 24 ? 57 48 83 EC 20 48 8B DA 48 8B F9 48 85 C9 74 33",
    il2cpp_method_get_name: "48 8B 01 C3",
    il2cpp_class_get_fields: "48 89 5C 24 ? 57 48 83 EC 20 48 8B DA 48 8B F9 48 85 C9 74 33",
    il2cpp_field_get_name: "48 8B 01 C3",
    il2cpp_field_get_offset: "8B 41 18 C3"
};

let IL2CPP = {};

function resolveFunctions() {
    send({type: 'info', data: 'Scanning for IL2CPP functions...'});
    for (let name in Patterns) {
        let matches = Memory.scanSync(GameAssembly.base, GameAssembly.size, Patterns[name]);
        if (matches.length > 0) {
            IL2CPP[name] = matches[0].address;
        } else {
            // Fallback to export
            let exp = Module.findExportByName("GameAssembly.dll", name);
            if (exp) IL2CPP[name] = exp;
        }
    }
    
    if (!IL2CPP.il2cpp_domain_get) {
        send({type: 'error', data: 'Could not find il2cpp_domain_get. Patterns might be outdated.'});
        return false;
    }
    return true;
}

function dumpAll() {
    if (!resolveFunctions()) return;

    const domain_get = new NativeFunction(IL2CPP.il2cpp_domain_get, 'pointer', []);
    const domain_get_assemblies = new NativeFunction(IL2CPP.il2cpp_domain_get_assemblies, 'pointer', ['pointer', 'pointer']);
    const assembly_get_image = new NativeFunction(IL2CPP.il2cpp_assembly_get_image, 'pointer', ['pointer']);
    const image_get_class_count = new NativeFunction(IL2CPP.il2cpp_image_get_class_count, 'size_t', ['pointer']);
    const image_get_class = new NativeFunction(IL2CPP.il2cpp_image_get_class, 'pointer', ['pointer', 'size_t']);
    const class_get_name = new NativeFunction(IL2CPP.il2cpp_class_get_name, 'pointer', ['pointer']);
    const class_get_methods = new NativeFunction(IL2CPP.il2cpp_class_get_methods, 'pointer', ['pointer', 'pointer']);
    const method_get_name = new NativeFunction(IL2CPP.il2cpp_method_get_name, 'pointer', ['pointer']);
    const class_get_fields = new NativeFunction(IL2CPP.il2cpp_class_get_fields, 'pointer', ['pointer', 'pointer']);
    const field_get_name = new NativeFunction(IL2CPP.il2cpp_field_get_name, 'pointer', ['pointer']);
    const field_get_offset = new NativeFunction(IL2CPP.il2cpp_field_get_offset, 'uint32', ['pointer']);

    const domain = domain_get();
    let size_ptr = Memory.alloc(8);
    const assemblies_ptr = domain_get_assemblies(domain, size_ptr);
    const size = size_ptr.readU64();

    send({type: 'info', data: 'Found ' + size + ' assemblies. Starting dump...'});

    let results = {};

    for (let i = 0; i < size; i++) {
        const assembly = assemblies_ptr.add(i * Process.pointerSize).readPointer();
        const image = assembly_get_image(assembly);
        const classCount = image_get_class_count(image);

        for (let j = 0; j < classCount; j++) {
            const klass = image_get_class(image, j);
            const className = class_get_name(klass).readUtf8String();
            
            // Фильтруем только интересные классы (можно расширить)
            if (className.includes("Player") || className.includes("Weapon") || className.includes("Network")) {
                let classData = { fields: {}, methods: {} };

                // Dump Fields
                let iter = ptr(0);
                let field;
                while (!(field = class_get_fields(klass, Memory.alloc(8).writePointer(iter))).isNull()) {
                    const fieldName = field_get_name(field).readUtf8String();
                    const offset = field_get_offset(field);
                    classData.fields[fieldName] = "0x" + offset.toString(16).toUpperCase();
                    iter = field; // Simple iter logic for demo
                    if (Object.keys(classData.fields).length > 50) break; // Safety
                }

                results[className] = classData;
            }
        }
    }
    send({type: 'result', data: results});
}

rpc.exports = {
    runDump: dumpAll
};
"""

def on_message(message, data):
    if message['type'] == 'send':
        payload = message['payload']
        if payload['type'] == 'info':
            print(f"[*] {payload['data']}")
        elif payload['type'] == 'error':
            print(f"[-] {payload['data']}")
        elif payload['type'] == 'result':
            with open("pg3d_dump.json", "w") as f:
                json.dump(payload['data'], f, indent=4)
            print("[+] Dump complete! Saved to pg3d_dump.json")
            print("[+] Found classes: " + ", ".join(list(payload['data'].keys())[:10]) + "...")

def main():
    print("=== Pixel Gun 3D Full Dumper 2026 ===")
    try:
        # Пытаемся найти процесс
        session = None
        for proc in ["Pixel Gun 3D.exe", "PixelGun3D.exe", "Pixel Gun 3D"]:
            try:
                session = frida.attach(proc)
                print(f"[+] Attached to {proc}")
                break
            except:
                continue
        
        if not session:
            print("[-] Game process not found. Please start Pixel Gun 3D.")
            return

        script = session.create_script(JS_CODE)
        script.on('message', on_message)
        script.load()
        
        print("[*] Starting dump process (this may take a few seconds)...")
        script.exports.run_dump()
        
        print("[*] Press Enter to exit.")
        input()
        session.detach()
    except Exception as e:
        print(f"[-] Error: {e}")

if __name__ == "__main__":
    main()
