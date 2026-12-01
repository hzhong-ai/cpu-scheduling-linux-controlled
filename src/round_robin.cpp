#include <algorithm>
#include <cctype>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <queue>
#include <sstream>
#include <string>
#include <thread>
#include <unistd.h>
#include <utility>
#include <vector>

struct Process {
    int pid = 0;
    std::string name;
    int arrival_time = 0;
    int service_time = 0;
    int finish_time = 0;
    int turnaround_time = 0;
    int waiting_time = 0;
    float norm_turn = 0.0f;
};

struct ProcSample {
    int pid = 0;
    std::string name;
    unsigned long long cpu_ticks = 0;
};

namespace {

bool is_digits(const std::string& s) {
    if (s.empty()) return false;
    for (char c : s) {
        if (!std::isdigit(static_cast<unsigned char>(c))) return false;
    }
    return true;
}

std::vector<ProcSample> sample_proc_stat() {
    std::vector<ProcSample> samples;
    for (const auto& entry : std::filesystem::directory_iterator("/proc")) {
        if (!entry.is_directory()) continue;
        std::string dir_name = entry.path().filename().string();
        if (!is_digits(dir_name)) continue;

        std::ifstream stat_file(entry.path() / "stat");
        if (!stat_file.is_open()) continue;

        std::string line;
        if (!std::getline(stat_file, line)) continue;

        auto open_p = line.find('(');
        auto close_p = line.rfind(')');
        if (open_p == std::string::npos || close_p == std::string::npos || close_p <= open_p) {
            continue;
        }

        std::string proc_name = line.substr(open_p + 1, close_p - open_p - 1);
        std::istringstream iss(line.substr(close_p + 2));

        char state = '?';
        long ppid = 0, pgrp = 0, session = 0, tty_nr = 0, tpgid = 0;
        unsigned long flags = 0, minflt = 0, cminflt = 0, majflt = 0, cmajflt = 0;
        unsigned long long utime = 0, stime = 0;

        if (!(iss >> state >> ppid >> pgrp >> session >> tty_nr >> tpgid >> flags
                  >> minflt >> cminflt >> majflt >> cmajflt >> utime >> stime)) {
            continue;
        }

        samples.push_back({std::stoi(dir_name), proc_name, utime + stime});
    }
    return samples;
}

// Extrae rafagas reales del sistema operativo Linux desde /proc/<pid>/stat
std::vector<Process> extract_os_processes(int max_processes = 6) {
    auto first = sample_proc_stat();
    std::this_thread::sleep_for(std::chrono::milliseconds(200));
    auto second = sample_proc_stat();

    long hz = sysconf(_SC_CLK_TCK);
    if (hz <= 0) hz = 100;

    std::vector<Process> procs;
    int arrival = 0;

    for (const auto& s2 : second) {
        auto it = std::find_if(first.begin(), first.end(),
                               [&](const ProcSample& s1) { return s1.pid == s2.pid; });
        if (it == first.end()) continue;

        unsigned long long delta = (s2.cpu_ticks > it->cpu_ticks) ? (s2.cpu_ticks - it->cpu_ticks) : 0;
        if (delta == 0) continue;

        int burst = static_cast<int>((delta * 100) / hz);
        burst = std::clamp(burst, 3, 10);

        Process p;
        p.pid = s2.pid;
        p.name = s2.name;
        p.arrival_time = arrival;
        p.service_time = burst;
        procs.push_back(p);

        arrival += 1;
        if (static_cast<int>(procs.size()) >= max_processes) break;
    }

    if (static_cast<int>(procs.size()) < max_processes) {
        for (const auto& s2 : second) {
            if (s2.cpu_ticks == 0) continue;
            bool exists = std::any_of(procs.begin(), procs.end(),
                                      [&](const Process& p) { return p.pid == s2.pid; });
            if (exists) continue;

            int burst = static_cast<int>((s2.cpu_ticks % 6) + 3);
            Process p;
            p.pid = s2.pid;
            p.name = s2.name;
            p.arrival_time = arrival;
            p.service_time = burst;
            procs.push_back(p);

            arrival += 1;
            if (static_cast<int>(procs.size()) >= max_processes) break;
        }
    }

    return procs;
}

void fill_in_wait_time(const std::vector<Process>& processes,
                       std::vector<std::vector<char>>& timeline,
                       int last_instant) {
    for (size_t i = 0; i < processes.size(); ++i) {
        int arr = processes[i].arrival_time;
        int fin = processes[i].finish_time;
        for (int t = arr; t < fin && t < last_instant; ++t) {
            if (timeline[t][i] != '*') {
                timeline[t][i] = '.';
            }
        }
    }
}

void run_round_robin(std::vector<Process>& processes,
                     int quantum,
                     std::vector<std::vector<char>>& timeline,
                     int last_instant) {
    std::queue<std::pair<int, int>> ready_queue;
    int j = 0;
    int n = static_cast<int>(processes.size());

    while (j < n && processes[j].arrival_time == 0) {
        ready_queue.push({j, processes[j].service_time});
        ++j;
    }

    int current_quantum = quantum;
    for (int time = 0; time < last_instant; ++time) {
        if (!ready_queue.empty()) {
            int idx = ready_queue.front().first;
            ready_queue.front().second -= 1;
            int remaining = ready_queue.front().second;
            int arr = processes[idx].arrival_time;
            int serv = processes[idx].service_time;
            --current_quantum;
            timeline[time][idx] = '*';

            while (j < n && processes[j].arrival_time == time + 1) {
                ready_queue.push({j, processes[j].service_time});
                ++j;
            }

            if (remaining == 0) {
                processes[idx].finish_time = time + 1;
                processes[idx].turnaround_time = processes[idx].finish_time - arr;
                processes[idx].waiting_time = processes[idx].turnaround_time - serv;
                processes[idx].norm_turn = static_cast<float>(processes[idx].turnaround_time) / serv;
                ready_queue.pop();
                current_quantum = quantum;
            } else if (current_quantum == 0) {
                ready_queue.pop();
                ready_queue.push({idx, remaining});
                current_quantum = quantum;
            }
        } else {
            while (j < n && processes[j].arrival_time == time + 1) {
                ready_queue.push({j, processes[j].service_time});
                ++j;
            }
        }
    }

    fill_in_wait_time(processes, timeline, last_instant);
}

void render_report(std::ostream& os,
                   const std::vector<Process>& processes,
                   const std::vector<std::vector<char>>& timeline,
                   int quantum,
                   int last_instant) {
    os << "Round Robin (Q=" << quantum << ") - Procesos reales de Linux (/proc)\n";
    os << "Cantidad de procesos: " << processes.size() << "\n\n";

    os << std::left << std::setw(8) << "PID"
       << std::setw(18) << "Proceso"
       << std::right << std::setw(9) << "Llegada"
       << std::setw(9) << "Rafaga"
       << std::setw(9) << "Fin"
       << std::setw(12) << "Turnaround"
       << std::setw(9) << "Espera"
       << std::setw(10) << "NormTurn" << "\n";
    os << std::string(84, '-') << "\n";

    double sum_wait = 0.0;
    double sum_tat = 0.0;
    for (const auto& p : processes) {
        std::string pname = p.name.size() > 16 ? p.name.substr(0, 16) : p.name;
        os << std::left << std::setw(8) << p.pid
           << std::setw(18) << pname
           << std::right << std::setw(9) << p.arrival_time
           << std::setw(9) << p.service_time
           << std::setw(9) << p.finish_time
           << std::setw(12) << p.turnaround_time
           << std::setw(9) << p.waiting_time
           << std::setw(10) << std::fixed << std::setprecision(2) << p.norm_turn << "\n";
        sum_wait += p.waiting_time;
        sum_tat += p.turnaround_time;
    }

    double n = processes.empty() ? 1.0 : static_cast<double>(processes.size());
    os << std::string(84, '-') << "\n";
    os << std::fixed << std::setprecision(2);
    os << "Tiempo de espera promedio:     " << (sum_wait / n) << " unidades\n";
    os << "Tiempo de retorno promedio:    " << (sum_tat / n) << " unidades\n\n";

    os << "Timeline ('*' = ejecutando, '.' = esperando)\n";
    os << std::left << std::setw(17) << "Proceso" << "|";
    for (int t = 0; t < last_instant; ++t) {
        os << (t % 10);
    }
    os << "|\n";
    os << std::string(18 + static_cast<size_t>(last_instant) + 1, '-') << "\n";

    for (size_t i = 0; i < processes.size(); ++i) {
        std::string pname = processes[i].name.size() > 16 ? processes[i].name.substr(0, 16) : processes[i].name;
        os << std::left << std::setw(17) << pname << "|";
        for (int t = 0; t < last_instant; ++t) {
            os << timeline[t][i];
        }
        os << "|\n";
    }
}

} // namespace

int main() {
    const int quantum = 3;
    std::vector<Process> processes = extract_os_processes(6);
    if (processes.empty()) {
        std::cerr << "No se pudieron extraer procesos desde /proc.\n";
        return 1;
    }

    int last_instant = 0;
    for (const auto& p : processes) {
        last_instant = std::max(last_instant, p.arrival_time) + p.service_time;
    }

    std::vector<std::vector<char>> timeline(
        static_cast<size_t>(last_instant),
        std::vector<char>(processes.size(), ' ')
    );

    run_round_robin(processes, quantum, timeline, last_instant);
    render_report(std::cout, processes, timeline, quantum, last_instant);

    std::ofstream out_file("round_robin_resultado.txt");
    if (out_file.is_open()) {
        render_report(out_file, processes, timeline, quantum, last_instant);
        std::cout << "\nResultado guardado en: round_robin_resultado.txt\n";
    }
    return 0;
}
