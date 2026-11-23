#ifndef SCHEDULER_H
#define SCHEDULER_H

#include <vector>
#include <string>
#include "process.h"

class Scheduler {
protected:
    int last_instant;
    std::vector<std::vector<char>> timeline;
    std::vector<Process> processes;

    void fill_in_wait_time();

public:
    Scheduler(int last_inst, const std::vector<Process>& procs);
    virtual ~Scheduler() = default;

    virtual void execute() = 0;
    virtual std::string get_name() const = 0;

    void print_timeline() const;
    void print_stats() const;
    const std::vector<std::vector<char>>& get_timeline() const;
    const std::vector<Process>& get_processes() const;
};

#endif
