#ifndef PARSER_H
#define PARSER_H

#include "process.h"
#include <algorithm>
#include <cstdlib>
#include <dirent.h>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <unistd.h>
#include <vector>

struct RawProc {
    Process proc;
    int ppid = 0;
    unsigned long long cpu_ticks = 0;
    unsigned long long start_ticks = 0;
};

// Convierte string a entero positivo estricto (evita aceptar "12abc")
inline bool parse_pid_str(const std::string& s, int& pid) {
    if (s.empty()) return false;
    char* end = nullptr;
    long val = std::strtol(s.c_str(), &end, 10);
    if (end == s.c_str() || *end != '\0' || val <= 0) return false;
    pid = static_cast<int>(val);
    return true;
}

// Lee un proceso real desde /proc/<pid>/stat (man 5 proc_pid_stat)
inline bool read_proc_stat(int pid, RawProc& out) {
    std::ifstream file("/proc/" + std::to_string(pid) + "/stat");
    std::string line;
    if (!std::getline(file, line)) return false;

    size_t l = line.find('(');
    size_t r = line.rfind(')');
    if (l == std::string::npos || r == std::string::npos || r <= l) return false;

    std::string name = line.substr(l + 1, r - l - 1);
    for (char& c : name) {
        if (c == ' ' || c == '\t') c = '_';
    }
    if (name.empty()) name = "proc_" + std::to_string(pid);
    if (name.size() > 15) name = name.substr(0, 15);

    std::istringstream iss(line.substr(r + 2));
    std::vector<std::string> col;
    std::string tok;
    while (iss >> tok) col.push_back(tok);
    if (col.size() <= 19) return false;
    if (col[0] == "Z" || col[0] == "X") return false; // ignora procesos zombies/muertos

    // Campos proc(5) tras ')': 1=ppid, 11=utime, 12=stime, 16=nice, 19=starttime
    long ppid = std::strtol(col[1].c_str(), nullptr, 10);
    unsigned long long utime = std::strtoull(col[11].c_str(), nullptr, 10);
    unsigned long long stime = std::strtoull(col[12].c_str(), nullptr, 10);
    long nice_val = std::strtol(col[16].c_str(), nullptr, 10);
    unsigned long long start = std::strtoull(col[19].c_str(), nullptr, 10);

    out.proc.pid = pid;
    out.proc.name = name;
    out.proc.priority = std::max(0, static_cast<int>(nice_val + 20)); // nice [-20..19] -> [0..39]
    out.ppid = static_cast<int>(ppid);
    out.cpu_ticks = utime + stime;
    out.start_ticks = start;
    return true;
}

// Convierte procesos reales al modelo discreto (llegada 0,1,2... y rafaga [1..10])
inline std::vector<Process> build_processes(std::vector<RawProc>& raw) {
    if (raw.empty()) return {};

    std::sort(raw.begin(), raw.end(), [](const RawProc& a, const RawProc& b) {
        return a.start_ticks < b.start_ticks;
    });

    unsigned long long max_ticks = 1;
    for (const auto& r : raw) {
        if (r.cpu_ticks > max_ticks) max_ticks = r.cpu_ticks;
    }

    std::vector<Process> procs;
    for (size_t i = 0; i < raw.size(); ++i) {
        Process p = raw[i].proc;
        p.arrival_time = static_cast<int>(i);
        p.service_time = 1 + static_cast<int>((raw[i].cpu_ticks * 9ULL) / max_ticks);
        procs.push_back(p);
    }
    return procs;
}

// Escanea /proc de forma nativa (omitidos PIDs <= 2 y kernel threads con ppid == 2)
inline std::vector<RawProc> scan_proc_dir(size_t limit = 5) {
    std::vector<RawProc> found;
    DIR* dir = opendir("/proc");
    if (!dir) return found;

    struct dirent* ent = nullptr;
    while ((ent = readdir(dir)) != nullptr) {
        int pid = 0;
        if (!parse_pid_str(ent->d_name, pid) || pid <= 2) continue;
        RawProc r;
        if (read_proc_stat(pid, r) && r.ppid != 2 && r.cpu_ticks > 0) {
            found.push_back(r);
        }
    }
    closedir(dir);

    std::sort(found.begin(), found.end(), [](const RawProc& a, const RawProc& b) {
        return a.cpu_ticks > b.cpu_ticks;
    });
    if (found.size() > limit) found.resize(limit);
    return found;
}

inline void add_unique_pid(std::vector<int>& pids, int pid) {
    if (pid > 0 && std::find(pids.begin(), pids.end(), pid) == pids.end()) {
        pids.push_back(pid);
    }
}

// Punto de entrada para los planificadores:
//   ./bin 1465 7620          -> lee esos PIDs reales
//   ./bin --pids 1465,7620   -> lee PIDs separados por coma
//   pidof app | ./bin        -> lee PIDs desde stdin
//   ./bin                    -> toma hasta 5 procesos reales activos de /proc
inline std::vector<Process> parse_processes(int argc, char* argv[]) {
    std::vector<int> pids;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        int pid = 0;
        if (arg == "--pids" && i + 1 < argc) {
            std::stringstream ss(argv[++i]);
            std::string part;
            while (std::getline(ss, part, ',')) {
                if (parse_pid_str(part, pid)) add_unique_pid(pids, pid);
            }
        } else if (parse_pid_str(arg, pid)) {
            add_unique_pid(pids, pid);
        }
    }

    if (pids.empty() && !isatty(STDIN_FILENO)) {
        std::string tok;
        int pid = 0;
        while (std::cin >> tok) {
            if (parse_pid_str(tok, pid)) add_unique_pid(pids, pid);
       // throw except pid para que no recuerde 
        }
    }

    std::vector<RawProc> raw;
    if (!pids.empty()) {
        for (int pid : pids) {
            RawProc r;
            if (read_proc_stat(pid, r)) raw.push_back(r);
            else std::cerr << "[parser] No se pudo leer /proc/" << pid << "/stat\n";
        }
    } else {
        raw = scan_proc_dir(5);
    }

    return build_processes(raw);
}

template <typename PriorityProc>
inline std::vector<PriorityProc> parse_priority_processes(int argc, char* argv[]) {
    std::vector<Process> base = parse_processes(argc, argv);
    std::vector<PriorityProc> out;
    for (const auto& p : base) {
        PriorityProc item;
        item.proc = p;
        item.initial_priority = p.priority;
        out.push_back(item);
    }
    return out;
}

#endif
