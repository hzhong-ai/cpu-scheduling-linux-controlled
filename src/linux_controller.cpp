#include "linux_controller.h"
#include <iostream>
#include <fstream>
#include <sstream>
#include <unistd.h>
#include <signal.h>
#include <sys/wait.h>
#include <cstdlib>
#include <iomanip>

LinuxController::LinuxController() {}

LinuxController::~LinuxController() {
    terminate_all();
}

bool LinuxController::spawn_controlled_workload(std::vector<Process>& procs) {
    for (size_t i = 0; i < procs.size(); i++) {
        pid_t pid = fork();
        if (pid < 0) {
            std::cerr << "Failed to fork controlled process " << procs[i].name << "\n";
            return false;
        } else if (pid == 0) {
            raise(SIGSTOP);
            volatile unsigned long counter = 0;
            while (true) {
                counter++;
                if (counter == 0) counter = 1;
            }
            exit(0);
        } else {
            int status;
            waitpid(pid, &status, WUNTRACED);
            child_pids.push_back(pid);
            procs[i].system_pid = pid;
        }
    }
    return true;
}

void LinuxController::pause_process(pid_t pid) {
    if (pid > 0) {
        kill(pid, SIGSTOP);
    }
}

void LinuxController::resume_process(pid_t pid) {
    if (pid > 0) {
        kill(pid, SIGCONT);
    }
}

void LinuxController::step_process(pid_t pid, int duration_ms) {
    if (pid > 0) {
        kill(pid, SIGCONT);
        usleep(duration_ms * 1000);
        kill(pid, SIGSTOP);
    }
}

LinuxProcessStat LinuxController::read_proc_stat(pid_t pid) {
    LinuxProcessStat st = {pid, 0, 0, 0, 0};
    std::string path = "/proc/" + std::to_string(pid) + "/stat";
    std::ifstream file(path);
    if (!file.is_open()) return st;

    std::string line;
    if (!std::getline(file, line)) return st;

    auto close_paren = line.rfind(')');
    if (close_paren == std::string::npos) return st;

    std::string rest = line.substr(close_paren + 2);
    std::istringstream iss(rest);
    char state;
    long ppid, pgrp, session, tty_nr, tpgid;
    unsigned long flags, minflt, cminflt, majflt, cmajflt;
    unsigned long utime = 0, stime = 0;
    long cutime, cstime, priority = 0, nice = 0;

    iss >> state >> ppid >> pgrp >> session >> tty_nr >> tpgid >> flags
        >> minflt >> cminflt >> majflt >> cmajflt >> utime >> stime
        >> cutime >> cstime >> priority >> nice;

    st.utime = utime;
    st.stime = stime;
    st.priority = priority;
    st.nice = nice;
    return st;
}

void LinuxController::terminate_all() {
    for (pid_t pid : child_pids) {
        if (pid > 0) {
            kill(pid, SIGKILL);
            waitpid(pid, nullptr, 0);
        }
    }
    child_pids.clear();
}

void LinuxController::run_controlled_demo(const std::string& algorithm_type, int quantum_ms) {
    std::cout << "\n=================================================================\n";
    std::cout << "  CONTROLLED LINUX OS PROCESS ENVIRONMENT: " << algorithm_type << "\n";
    std::cout << "=================================================================\n";

    std::vector<Process> controlled_procs = {
        Process("Worker_A", 0, 4, 1, 100),
        Process("Worker_B", 0, 6, 2, 200),
        Process("Worker_C", 0, 3, 3, 300),
        Process("Worker_D", 0, 5, 1, 100)
    };

    std::cout << "Spawning 4 real Linux child processes via fork()...\n";
    if (!spawn_controlled_workload(controlled_procs)) {
        std::cerr << "Aborting controlled environment due to fork error.\n";
        return;
    }

    for (const auto& p : controlled_procs) {
        std::cout << "  Created [" << p.name << "] with Linux PID: " << p.system_pid
                  << " | Service=" << p.service_time << " slices | Priority=" << p.priority
                  << " | Tickets=" << p.tickets << "\n";
    }

    std::cout << "\nDispatching processes via POSIX signals (SIGCONT / SIGSTOP)...\n";
    std::cout << std::left << std::setw(12) << "TIME SLICE"
              << std::setw(15) << "ACTIVE TASK"
              << std::setw(12) << "LINUX PID"
              << std::setw(15) << "KERNEL TICKS"
              << std::setw(15) << "STATUS" << "\n";
    std::cout << std::string(69, '-') << "\n";

    int slice = 0;
    bool any_active = true;
    while (any_active && slice < 25) {
        int selected_idx = -1;

        if (algorithm_type == "FCFS") {
            for (size_t i = 0; i < controlled_procs.size(); i++) {
                if (controlled_procs[i].remaining_time > 0) {
                    selected_idx = i;
                    break;
                }
            }
        } else if (algorithm_type == "Priority") {
            int best_prio = 1e9;
            for (size_t i = 0; i < controlled_procs.size(); i++) {
                if (controlled_procs[i].remaining_time > 0 && controlled_procs[i].priority < best_prio) {
                    best_prio = controlled_procs[i].priority;
                    selected_idx = i;
                }
            }
        } else if (algorithm_type == "Queue" || algorithm_type == "RR") {
            int start_idx = slice % controlled_procs.size();
            for (size_t k = 0; k < controlled_procs.size(); k++) {
                int cand = (start_idx + k) % controlled_procs.size();
                if (controlled_procs[cand].remaining_time > 0) {
                    selected_idx = cand;
                    break;
                }
            }
        } else if (algorithm_type == "Lottery") {
            int total_tix = 0;
            std::vector<int> candidates;
            for (size_t i = 0; i < controlled_procs.size(); i++) {
                if (controlled_procs[i].remaining_time > 0) {
                    candidates.push_back(i);
                    total_tix += controlled_procs[i].tickets;
                }
            }
            if (!candidates.empty() && total_tix > 0) {
                int win = rand() % total_tix;
                int sum = 0;
                for (int cand : candidates) {
                    sum += controlled_procs[cand].tickets;
                    if (sum > win) {
                        selected_idx = cand;
                        break;
                    }
                }
            }
        }

        if (selected_idx == -1) break;

        auto& p = controlled_procs[selected_idx];
        step_process(p.system_pid, quantum_ms);
        p.remaining_time--;

        LinuxProcessStat st = read_proc_stat(p.system_pid);

        std::cout << std::left << std::setw(12) << ("Slice " + std::to_string(slice + 1))
                  << std::setw(15) << p.name
                  << std::setw(12) << p.system_pid
                  << std::setw(15) << (std::to_string(st.utime + st.stime) + " ticks")
                  << std::setw(15) << (p.remaining_time == 0 ? "FINISHED" : "PAUSED (SIGSTOP)") << "\n";

        slice++;
        any_active = false;
        for (const auto& cp : controlled_procs) {
            if (cp.remaining_time > 0) {
                any_active = true;
                break;
            }
        }
    }

    std::cout << std::string(69, '-') << "\n";
    std::cout << "Cleaning up child processes with SIGKILL...\n";
    terminate_all();
    std::cout << "Controlled environment demo completed successfully.\n";
}
