#ifndef LINUX_CONTROLLER_H
#define LINUX_CONTROLLER_H

#include <vector>
#include <string>
#include <sys/types.h>
#include "process.h"

struct LinuxProcessStat {
    pid_t pid;
    unsigned long utime;
    unsigned long stime;
    long priority;
    long nice;
};

class LinuxController {
private:
    std::vector<pid_t> child_pids;

public:
    LinuxController();
    ~LinuxController();

    bool spawn_controlled_workload(std::vector<Process>& procs);
    void pause_process(pid_t pid);
    void resume_process(pid_t pid);
    void step_process(pid_t pid, int duration_ms);
    LinuxProcessStat read_proc_stat(pid_t pid);
    void terminate_all();
    void run_controlled_demo(const std::string& algorithm_type, int quantum_ms = 50);
};

#endif
