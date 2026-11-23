#ifndef FCFS_H
#define FCFS_H

#include "scheduler.h"

class FCFSScheduler : public Scheduler {
public:
    FCFSScheduler(int last_inst, const std::vector<Process>& procs);
    void execute() override;
    std::string get_name() const override;
};

#endif
