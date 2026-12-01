#include <iostream>
#include <fstream>
#include <sstream>
#include <filesystem>
#include <vector>
#include <queue>
#include <string>
#include <unistd.h>

using namespace std;
namespace fs = filesystem;

#define QUANTUM 3
#define MAX_PROCS 6
#define SAMPLE_US 200000
#define CLAMP_VAL(x, lo, hi) ((x) < (lo) ? (lo) : ((x) > (hi) ? (hi) : (x)))

struct Process {
    int pid = 0;
    string name;
    int arrival_time = 0;
    int service_time = 0;
    int finish_time = 0;
    int turnaround_time = 0;
    int waiting_time = 0;
    float norm_turn = 0.0f;
};

struct ProcSample {
    int pid = 0;
    string name;
    unsigned long long cpu_ticks = 0;
};

static bool is_digits(const string& s) {
    if (s.empty()) return false;
    for (char c : s) {
        if (c < '0' || c > '9') return false;
    }
    return true;
}

static string pad_right(const string& s, size_t width) {
    if (s.size() >= width) return s.substr(0, width);
    return s + string(width - s.size(), ' ');
}

static string pad_left(const string& s, size_t width) {
    if (s.size() >= width) return s;
    return string(width - s.size(), ' ') + s;
}

static vector<ProcSample> sample_proc_stat() {
    vector<ProcSample> samples;
    for (const auto& entry : fs::directory_iterator("/proc")) {
        if (!entry.is_directory()) continue;
        string dir_name = entry.path().filename().string();
        if (!is_digits(dir_name)) continue;

        ifstream stat_file(entry.path() / "stat");
        if (!stat_file.is_open()) continue;

        string line;
        if (!getline(stat_file, line)) continue;

        size_t open_p = line.find('(');
        size_t close_p = line.rfind(')');
        if (open_p == string::npos || close_p == string::npos || close_p <= open_p) continue;

        string proc_name = line.substr(open_p + 1, close_p - open_p - 1);
        istringstream iss(line.substr(close_p + 2));

        char state = '?';
        long ppid = 0, pgrp = 0, session = 0, tty_nr = 0, tpgid = 0;
        unsigned long flags = 0, minflt = 0, cminflt = 0, majflt = 0, cmajflt = 0;
        unsigned long long utime = 0, stime = 0;

        if (!(iss >> state >> ppid >> pgrp >> session >> tty_nr >> tpgid >> flags
                  >> minflt >> cminflt >> majflt >> cmajflt >> utime >> stime)) {
            continue;
        }
        samples.push_back({stoi(dir_name), proc_name, utime + stime});
    }
    return samples;
}

static bool pid_exists(const vector<Process>& procs, int pid) {
    for (const auto& p : procs) {
        if (p.pid == pid) return true;
    }
    return false;
}

// Extrae rafagas reales del sistema operativo Linux desde /proc/<pid>/stat
static vector<Process> extract_os_processes(int max_procs) {
    vector<ProcSample> first = sample_proc_stat();
    usleep(SAMPLE_US);
    vector<ProcSample> second = sample_proc_stat();

    long hz = sysconf(_SC_CLK_TCK);
    if (hz <= 0) hz = 100;

    vector<Process> procs;
    int arrival = 0;

    for (const auto& s2 : second) {
        for (const auto& s1 : first) {
            if (s1.pid != s2.pid) continue;
            unsigned long long delta = (s2.cpu_ticks > s1.cpu_ticks) ? (s2.cpu_ticks - s1.cpu_ticks) : 0;
            if (delta == 0) break;

            int burst = static_cast<int>((delta * 100) / hz);
            burst = CLAMP_VAL(burst, 3, 10);

            Process p;
            p.pid = s2.pid;
            p.name = s2.name;
            p.arrival_time = arrival;
            p.service_time = burst;
            procs.push_back(p);

            arrival += 1;
            break;
        }
        if (static_cast<int>(procs.size()) >= max_procs) break;
    }

    if (static_cast<int>(procs.size()) < max_procs) {
        for (const auto& s2 : second) {
            if (s2.cpu_ticks == 0 || pid_exists(procs, s2.pid)) continue;

            int burst = static_cast<int>((s2.cpu_ticks % 6) + 3);
            Process p;
            p.pid = s2.pid;
            p.name = s2.name;
            p.arrival_time = arrival;
            p.service_time = burst;
            procs.push_back(p);

            arrival += 1;
            if (static_cast<int>(procs.size()) >= max_procs) break;
        }
    }

    return procs;
}

static void fill_in_wait_time(const vector<Process>& processes,
                              vector<vector<char>>& timeline,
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

static void run_round_robin(vector<Process>& processes,
                            int quantum,
                            vector<vector<char>>& timeline,
                            int last_instant) {
    queue<int> ready_queue;
    vector<int> remaining(processes.size(), 0);
    for (size_t i = 0; i < processes.size(); ++i) {
        remaining[i] = processes[i].service_time;
    }

    int j = 0;
    int n = static_cast<int>(processes.size());
    while (j < n && processes[j].arrival_time == 0) {
        ready_queue.push(j++);
    }

    int current_quantum = quantum;
    for (int time = 0; time < last_instant; ++time) {
        if (!ready_queue.empty()) {
            int idx = ready_queue.front();
            remaining[idx] -= 1;
            --current_quantum;
            timeline[time][idx] = '*';

            while (j < n && processes[j].arrival_time == time + 1) {
                ready_queue.push(j++);
            }

            if (remaining[idx] == 0) {
                processes[idx].finish_time = time + 1;
                processes[idx].turnaround_time = processes[idx].finish_time - processes[idx].arrival_time;
                processes[idx].waiting_time = processes[idx].turnaround_time - processes[idx].service_time;
                processes[idx].norm_turn = static_cast<float>(processes[idx].turnaround_time) / processes[idx].service_time;
                ready_queue.pop();
                current_quantum = quantum;
            } else if (current_quantum == 0) {
                ready_queue.pop();
                ready_queue.push(idx);
                current_quantum = quantum;
            }
        } else {
            while (j < n && processes[j].arrival_time == time + 1) {
                ready_queue.push(j++);
            }
        }
    }

    fill_in_wait_time(processes, timeline, last_instant);
}

static void render_report(ostream& os,
                          const vector<Process>& processes,
                          const vector<vector<char>>& timeline,
                          int quantum,
                          int last_instant) {
    os.setf(ios::fixed);
    os.precision(2);

    os << "Round Robin (Q=" << quantum << ") - Procesos reales de Linux (/proc)\n";
    os << "Cantidad de procesos: " << processes.size() << "\n\n";

    os << pad_right("PID", 8)
       << pad_right("Proceso", 18)
       << pad_left("Llegada", 9)
       << pad_left("Rafaga", 9)
       << pad_left("Fin", 9)
       << pad_left("Turnaround", 12)
       << pad_left("Espera", 9)
       << pad_left("NormTurn", 10) << "\n";
    os << string(84, '-') << "\n";

    double sum_wait = 0.0;
    double sum_tat = 0.0;
    for (const auto& p : processes) {
        os << pad_right(to_string(p.pid), 8)
           << pad_right(p.name, 16) << "  "
           << pad_left(to_string(p.arrival_time), 9)
           << pad_left(to_string(p.service_time), 9)
           << pad_left(to_string(p.finish_time), 9)
           << pad_left(to_string(p.turnaround_time), 12)
           << pad_left(to_string(p.waiting_time), 9)
           << "    " << p.norm_turn << "\n";
        sum_wait += p.waiting_time;
        sum_tat += p.turnaround_time;
    }

    double n = processes.empty() ? 1.0 : static_cast<double>(processes.size());
    os << string(84, '-') << "\n";
    os << "Tiempo de espera promedio:  " << (sum_wait / n) << " unidades\n";
    os << "Tiempo de retorno promedio: " << (sum_tat / n) << " unidades\n\n";

    os << "Timeline ('*' = ejecutando, '.' = esperando)\n";
    os << pad_right("Proceso", 17) << "|";
    for (int t = 0; t < last_instant; ++t) {
        os << (t % 10);
    }
    os << "|\n";
    os << string(18 + static_cast<size_t>(last_instant) + 1, '-') << "\n";

    for (size_t i = 0; i < processes.size(); ++i) {
        os << pad_right(processes[i].name, 16) << " |";
        for (int t = 0; t < last_instant; ++t) {
            os << timeline[t][i];
        }
        os << "|\n";
    }
}

int main() {
    vector<Process> processes = extract_os_processes(MAX_PROCS);
    if (processes.empty()) {
        cerr << "No se pudieron extraer procesos desde /proc.\n";
        return 1;
    }

    int last_instant = 0;
    for (const auto& p : processes) {
        int start = (last_instant > p.arrival_time) ? last_instant : p.arrival_time;
        last_instant = start + p.service_time;
    }

    vector<vector<char>> timeline(
        static_cast<size_t>(last_instant),
        vector<char>(processes.size(), ' ')
    );

    run_round_robin(processes, QUANTUM, timeline, last_instant);
    render_report(cout, processes, timeline, QUANTUM, last_instant);

    ofstream out_file("round_robin_resultado.txt");
    if (out_file.is_open()) {
        render_report(out_file, processes, timeline, QUANTUM, last_instant);
        cout << "\nResultado guardado en: round_robin_resultado.txt\n";
    }
    return 0;
}
